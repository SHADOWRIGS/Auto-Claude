-- NEXORA: профиль, агенты, память, лимиты расходов на AI и подписка.

-- ---------------------------------------------------------------------------
-- 1. Настройки, тарифы, модели. Меняет владелец через функцию, читают функции базы.
-- ---------------------------------------------------------------------------
alter table private.platform_settings
  add column ai_enabled boolean not null default true,
  add column ai_daily_usd numeric(10, 2) not null default 3 check (ai_daily_usd between 0 and 10000);

create table private.plans (
  key text primary key check (key in ('free', 'pro', 'owner')),
  monthly_usd numeric(10, 2) not null check (monthly_usd between 0 and 10000),
  agent_limit integer not null check (agent_limit > 0),
  smart_model boolean not null
);
insert into private.plans values
  ('free', 0.30, 2, false),
  ('pro', 5.00, 10, true),
  ('owner', 20.00, 10, true);

-- Цены за миллион токенов в долларах. При смене цены или модели нужна миграция.
create table private.ai_models (
  key text primary key,
  model_id text not null,
  input_usd numeric not null,
  output_usd numeric not null
);
insert into private.ai_models values
  ('fast', 'claude-haiku-5-5', 0.10, 0.50),
  ('smart', 'claude-sonnet-5-6', 2.00, 10.00);

-- ---------------------------------------------------------------------------
-- 2. Данные пользователя
-- ---------------------------------------------------------------------------
alter table public.profiles add column bio text not null default '' check (char_length(bio) <= 300);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  template text not null default 'custom' check (char_length(template) <= 20),
  color text not null default 'green' check (color in ('green', 'blue', 'violet', 'rose', 'amber', 'slate')),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  tone text not null default 'friendly' check (tone in ('friendly', 'business', 'brief')),
  model text not null default 'fast' references private.ai_models (key),
  use_memory boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index agents_owner on public.agents (owner_id, created_at);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  agent_id uuid not null,
  title text not null,
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  -- Владелец входит в ключ: сослаться на чужого агента нельзя.
  foreign key (agent_id, owner_id) references public.agents (id, owner_id) on delete cascade
);
create index conversations_owner on public.conversations (owner_id, updated_at desc);
create index conversations_agent on public.conversations (agent_id);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null,
  owner_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id) references public.conversations (id, owner_id) on delete cascade
);
create index messages_conversation on public.messages (conversation_id, id);

create table public.agent_memories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  agent_id uuid not null,
  content text not null check (char_length(btrim(content)) between 1 and 300),
  -- Откуда агент это знает. Пусто, если факт записан вручную или чат удалён.
  conversation_id uuid references public.conversations (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (agent_id, owner_id) references public.agents (id, owner_id) on delete cascade
);
create index agent_memories_agent on public.agent_memories (agent_id, created_at);
create index agent_memories_conversation on public.agent_memories (conversation_id);

-- Учёт расходов. Переживает удаление чата, иначе лимит обходился бы удалением.
create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  client_id uuid not null,
  model text not null references private.ai_models (key),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  input_tokens integer,
  output_tokens integer,
  -- До ответа здесь верхняя оценка, после ответа настоящая стоимость.
  cost_usd numeric(12, 6) not null check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  unique (owner_id, client_id)
);
create index ai_runs_owner on public.ai_runs (owner_id, created_at);
create index ai_runs_created on public.ai_runs (created_at);
create index ai_runs_conversation on public.ai_runs (conversation_id);

create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  customer_id text not null unique,
  subscription_id text,
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. Внутренние функции
-- ---------------------------------------------------------------------------
create function private.plan_of(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.platform_roles where user_id = p_user and role = 'founder') then 'owner'
    when exists (select 1 from public.subscriptions where user_id = p_user and status in ('active', 'trialing', 'past_due')) then 'pro'
    else 'free' end;
$$;

create function private.month_spend(p_user uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cost_usd), 0) from public.ai_runs
  where owner_id = p_user and created_at >= date_trunc('month', now());
$$;

create function private.today_spend()
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cost_usd), 0) from public.ai_runs where created_at >= date_trunc('day', now());
$$;

-- Ограничения тарифа на агента. Блокировка не даёт обойти счётчик параллельными запросами.
create function private.guard_agent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_plan private.plans%rowtype;
begin
  select * into v_plan from private.plans where key = private.plan_of(new.owner_id);
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 1));
    if (select count(*) from public.agents where owner_id = new.owner_id) >= v_plan.agent_limit then
      raise exception 'agent_limit' using errcode = '42501';
    end if;
  end if;
  if new.model = 'smart' and not v_plan.smart_model and (tg_op = 'INSERT' or old.model <> 'smart') then
    raise exception 'plan_required' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger agents_guard before insert or update on public.agents
  for each row execute function private.guard_agent();

create function private.guard_memory()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.agent_id::text, 2));
  if (select count(*) from public.agent_memories where agent_id = new.agent_id) >= 40 then
    raise exception 'memory_limit' using errcode = '42501';
  end if;
  if new.conversation_id is not null and not exists (
    select 1 from public.conversations where id = new.conversation_id and owner_id = new.owner_id and agent_id = new.agent_id
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger agent_memories_guard before insert on public.agent_memories
  for each row execute function private.guard_memory();

-- ---------------------------------------------------------------------------
-- 4. Функции API
-- ---------------------------------------------------------------------------
-- Проверяет выключатель и лимиты, резервирует деньги, сохраняет вопрос и отдаёт
-- серверу всё для запроса к модели. Вызывается от имени самого пользователя.
create function public.start_ai_run(p_agent uuid, p_conversation uuid, p_client_id uuid, p_text text)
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
    where key = case when v_agent.model = 'smart' and not v_plan.smart_model then 'fast' else v_agent.model end;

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

  insert into public.ai_runs (owner_id, conversation_id, client_id, model, cost_usd)
    values (v_user, v_conversation, p_client_id, v_model.key, v_reserve) returning id into v_run;
  return jsonb_build_object(
    'run_id', v_run, 'conversation_id', v_conversation, 'model_id', v_model.model_id, 'max_tokens', c_max_output,
    'agent', jsonb_build_object('name', v_agent.name, 'instructions', v_agent.instructions, 'tone', v_agent.tone),
    'memories', v_memories, 'messages', v_history
  );
end;
$$;

-- Только сервер: пользователь не должен сам объявлять, сколько стоил ответ.
-- Токены неизвестны (обрыв посреди ответа) — остаётся верхняя оценка.
create function public.finish_ai_run(p_run uuid, p_ok boolean, p_text text, p_input integer, p_output integer)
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
  where r.id = p_run and r.status = 'running' and m.key = r.model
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

-- Только сервер, после проверки подписи Stripe.
create function public.apply_subscription(
  p_user uuid, p_customer text, p_subscription text, p_status text, p_period_end timestamptz, p_cancel_at_end boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old public.subscriptions%rowtype;
begin
  select * into v_old from public.subscriptions where user_id = p_user for update;
  -- Запоздалое событие о старой подписке не отключает действующую новую.
  if v_old.subscription_id <> p_subscription and v_old.status in ('active', 'trialing', 'past_due')
     and p_status not in ('active', 'trialing', 'past_due') then
    return;
  end if;
  insert into public.subscriptions (user_id, customer_id, subscription_id, status, current_period_end, cancel_at_period_end)
    values (p_user, p_customer, p_subscription, p_status, p_period_end, p_cancel_at_end)
  on conflict (user_id) do update set
    customer_id = excluded.customer_id, subscription_id = excluded.subscription_id, status = excluded.status,
    current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now();
  if v_old.status is distinct from p_status then
    perform private.write_audit(p_user, 'subscription.changed', jsonb_build_object('status', p_status));
  end if;
end;
$$;

create function public.my_usage()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.mfa_ok() then (
    select jsonb_build_object(
      'plan', p.key, 'agent_limit', p.agent_limit, 'smart_model', p.smart_model,
      'used_percent', case when p.monthly_usd = 0 then 100
        else least(100, ceil(private.month_spend(auth.uid()) / p.monthly_usd * 100)) end)
    from private.plans p where p.key = private.plan_of(auth.uid())
  ) end;
$$;

create or replace function public.owner_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
    'registration_open', s.registration_open,
    'user_count', (select count(*) from public.profiles),
    'factor_count', private.verified_factor_count(auth.uid()),
    'subscriber_count', (select count(*) from public.subscriptions where status in ('active', 'trialing', 'past_due')),
    'ai_enabled', s.ai_enabled,
    'ai_daily_usd', s.ai_daily_usd,
    'ai_today_usd', round(private.today_spend(), 4),
    'ai_month_usd', (select round(coalesce(sum(cost_usd), 0), 4) from public.ai_runs where created_at >= date_trunc('month', now())),
    'free_usd', (select monthly_usd from private.plans where key = 'free'),
    'pro_usd', (select monthly_usd from private.plans where key = 'pro'),
    'owner_usd', (select monthly_usd from private.plans where key = 'owner')
  ) from private.platform_settings s);
end;
$$;

create function public.set_ai_limits(p_enabled boolean, p_daily numeric, p_free numeric, p_pro numeric, p_owner numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if num_nulls(p_enabled, p_daily, p_free, p_pro, p_owner) > 0 then
    raise exception 'invalid_value' using errcode = '22004';
  end if;
  -- WHERE обязателен: API Supabase отклоняет update без условия (safeupdate).
  update private.platform_settings set ai_enabled = p_enabled, ai_daily_usd = p_daily, updated_at = now(), updated_by = auth.uid() where id;
  update private.plans set monthly_usd = case key when 'free' then p_free when 'pro' then p_pro else p_owner end where key in ('free', 'pro', 'owner');
  perform private.write_audit(auth.uid(), 'ai.limits_changed',
    jsonb_build_object('enabled', p_enabled, 'daily', p_daily, 'free', p_free, 'pro', p_pro, 'owner', p_owner));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. RLS и права
-- ---------------------------------------------------------------------------
alter table private.plans enable row level security;
alter table private.ai_models enable row level security;

do $$
declare t text;
begin
  foreach t in array array['agents', 'conversations', 'messages', 'agent_memories', 'ai_runs', 'subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated
      using ((select private.mfa_ok())) with check ((select private.mfa_ok()))', t);
    execute format('create policy own_rows on public.%I for all to authenticated
      using (%I = (select auth.uid())) with check (%2$I = (select auth.uid()))', t,
      case t when 'subscriptions' then 'user_id' else 'owner_id' end);
  end loop;
end $$;

revoke all on public.agents, public.conversations, public.messages, public.agent_memories, public.ai_runs, public.subscriptions,
  private.plans, private.ai_models from public, anon, authenticated, service_role;
revoke all on all sequences in schema public from public, anon, authenticated, service_role;
revoke all on function private.plan_of(uuid), private.month_spend(uuid), private.today_spend(), private.guard_agent(), private.guard_memory(),
  public.start_ai_run(uuid, uuid, uuid, text), public.finish_ai_run(uuid, boolean, text, integer, integer),
  public.apply_subscription(uuid, text, text, text, timestamptz, boolean), public.my_usage(),
  public.set_ai_limits(boolean, numeric, numeric, numeric, numeric)
  from public, anon, authenticated, service_role;

grant update (bio) on public.profiles to authenticated;
grant select, delete on public.agents, public.conversations, public.agent_memories to authenticated;
grant insert (name, template, color, instructions, tone, model, use_memory),
  update (name, color, instructions, tone, model, use_memory) on public.agents to authenticated;
grant insert (agent_id, content, conversation_id) on public.agent_memories to authenticated;
-- Сообщения и расходы пишут только функции.
grant select on public.messages, public.ai_runs, public.subscriptions to authenticated;

grant execute on function public.start_ai_run(uuid, uuid, uuid, text), public.my_usage(),
  public.set_ai_limits(boolean, numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.finish_ai_run(uuid, boolean, text, integer, integer),
  public.apply_subscription(uuid, text, text, text, timestamptz, boolean) to service_role;
