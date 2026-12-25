-- Агенты работают на Gemini, DeepSeek или Claude. Сервис выбирает сервер по заданному ключу.

-- Для Gemini и DeepSeek взята самая высокая цена: платный тариф Gemini с 1 января 2027
-- и часы пик DeepSeek. На бесплатном ключе Gemini это условный расход, но лимиты он держит.
alter table private.ai_models add column provider text not null default 'claude'
  check (provider in ('gemini', 'deepseek', 'claude'));
alter table private.ai_models alter column provider drop default;
alter table private.ai_models drop constraint ai_models_pkey cascade;
alter table private.ai_models add primary key (provider, key);
insert into private.ai_models (provider, key, model_id, input_usd, output_usd) values
  ('gemini', 'fast', 'gemini-3.5-flash-lite', 0.30, 2.50),
  ('gemini', 'smart', 'gemini-3.8-flash', 1.50, 7.50),
  ('deepseek', 'fast', 'deepseek-flash', 0.30, 1.20),
  ('deepseek', 'smart', 'deepseek-v4-pro', 1.32, 3.96);

-- Вместе с прежним ключом ушли ссылки на модель: у агента осталась только её роль.
alter table public.agents add constraint agents_model_check check (model in ('fast', 'smart'));
alter table public.ai_runs add column provider text not null default 'claude';
alter table public.ai_runs alter column provider drop default;
alter table public.ai_runs add foreign key (provider, model) references private.ai_models (provider, key);

drop function public.start_ai_run(uuid, uuid, uuid, text);

-- ---------------------------------------------------------------------------
-- 4. Функции API
-- ---------------------------------------------------------------------------
-- Проверяет выключатель и лимиты, резервирует деньги, сохраняет вопрос и отдаёт
-- серверу всё для запроса к модели. Вызывается от имени самого пользователя.
create function public.start_ai_run(p_agent uuid, p_conversation uuid, p_client_id uuid, p_text text, p_provider text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c_max_output constant integer := 4096;
  c_history_bytes constant integer := 40000;
  v_user uuid := auth.uid();
  v_text text := btrim(p_text);
  v_settings private.platform_settings%rowtype;
  v_plan private.plans%rowtype;
  v_agent public.agents%rowtype;
  v_model private.ai_models%rowtype;
  v_conversation uuid := p_conversation;
  v_last public.messages%rowtype;
  v_memories jsonb := '[]';
  v_history jsonb;
  v_reserve numeric;
  v_run uuid;
begin
  if not private.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  if p_client_id is null or v_text is null or char_length(v_text) not between 1 and 4000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;

  -- Общая очередь: два одновременных запроса не пройдут по одному остатку.
  select * into v_settings from private.platform_settings for update;
  if exists (select 1 from public.ai_runs where owner_id = v_user and client_id = p_client_id) then
    raise exception 'duplicate_request' using errcode = '23505';
  end if;
  if not v_settings.ai_enabled then
    raise exception 'ai_disabled' using errcode = '42501';
  end if;

  select * into v_agent from public.agents where id = p_agent and owner_id = v_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_plan from private.plans where key = private.plan_of(v_user);
  -- Подписка могла закончиться уже после выбора умной модели.
  select * into v_model from private.ai_models
    where provider = p_provider and key = case when v_agent.model = 'smart' and not v_plan.smart_model then 'fast' else v_agent.model end;
  if not found then
    raise exception 'ai_not_configured' using errcode = '22023';
  end if;

  if v_conversation is null then
    insert into public.conversations (owner_id, agent_id, title)
      values (v_user, v_agent.id, left(regexp_replace(v_text, '\s+', ' ', 'g'), 60)) returning id into v_conversation;
  else
    update public.conversations set updated_at = now()
      where id = v_conversation and owner_id = v_user and agent_id = v_agent.id;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;

  -- Повтор после сбоя: вопрос уже сохранён и ждёт ответа, второй раз не пишем.
  select * into v_last from public.messages where conversation_id = v_conversation order by id desc limit 1;
  if v_last.role is distinct from 'user' or v_last.content <> v_text then
    insert into public.messages (conversation_id, owner_id, role, content)
      values (v_conversation, v_user, 'user', v_text);
  end if;

  if v_agent.use_memory then
    select coalesce(jsonb_agg(content order by created_at), '[]') into v_memories
      from public.agent_memories where agent_id = v_agent.id;
  end if;
  -- Последние сообщения, пока помещаются в бюджет контекста.
  select jsonb_agg(jsonb_build_object('role', role, 'content', content) order by id) into v_history from (
    select id, role, content, sum(octet_length(content)) over (order by id desc) as total
    from public.messages where conversation_id = v_conversation order by id desc limit 40
  ) recent where total <= c_history_bytes;

  -- Токенов не больше, чем байтов, поэтому оценка сверху честная.
  v_reserve := ((octet_length(v_history::text) + octet_length(v_memories::text) + octet_length(v_agent.instructions) + 2000)
    * v_model.input_usd + c_max_output * v_model.output_usd) / 1000000;
  if private.month_spend(v_user) + v_reserve > v_plan.monthly_usd then
    raise exception 'month_limit' using errcode = '42501';
  end if;
  if private.today_spend() + v_reserve > v_settings.ai_daily_usd then
    raise exception 'daily_limit' using errcode = '42501';
  end if;

  insert into public.ai_runs (owner_id, conversation_id, client_id, provider, model, cost_usd)
    values (v_user, v_conversation, p_client_id, v_model.provider, v_model.key, v_reserve) returning id into v_run;
  return jsonb_build_object(
    'run_id', v_run, 'conversation_id', v_conversation, 'model_id', v_model.model_id, 'max_tokens', c_max_output,
    'agent', jsonb_build_object('name', v_agent.name, 'instructions', v_agent.instructions, 'tone', v_agent.tone),
    'memories', v_memories, 'messages', v_history
  );
end;
$$;

-- Только сервер: пользователь не должен сам объявлять, сколько стоил ответ.
-- Токены неизвестны (обрыв посреди ответа) — остаётся верхняя оценка.
create or replace function public.finish_ai_run(p_run uuid, p_ok boolean, p_text text, p_input integer, p_output integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_run public.ai_runs%rowtype;
begin
  update public.ai_runs r set
    status = case when p_ok then 'done' else 'failed' end,
    input_tokens = p_input,
    output_tokens = p_output,
    cost_usd = case when p_input is null or p_output is null then r.cost_usd
      else (p_input * m.input_usd + p_output * m.output_usd) / 1000000 end
  from private.ai_models m
  where r.id = p_run and r.status = 'running' and m.provider = r.provider and m.key = r.model
  returning r.* into v_run;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Чат могли удалить, пока агент отвечал.
  if btrim(coalesce(p_text, '')) <> '' and v_run.conversation_id is not null then
    insert into public.messages (conversation_id, owner_id, role, content)
      values (v_run.conversation_id, v_run.owner_id, 'assistant', p_text);
  end if;
end;
$$;

revoke all on function public.start_ai_run(uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.start_ai_run(uuid, uuid, uuid, text, text) to authenticated;
