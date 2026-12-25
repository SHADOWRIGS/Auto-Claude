-- Цены открытых моделей Ollama и бесплатный запуск модели на устройстве человека.
alter table private.ai_models drop constraint ai_models_provider_check;
alter table private.ai_models add constraint ai_models_provider_check
  check (provider in ('gemini', 'deepseek', 'claude', 'ollama', 'local'));
insert into private.ai_models (provider, key, model_id, input_usd, output_usd) values
  ('ollama', 'fast', 'gpt-oss:20b', 0.07, 0.30), ('ollama', 'smart', 'gpt-oss:120b', 0.15, 0.60),
  ('local', 'fast', 'local', 0, 0), ('local', 'smart', 'local', 0, 0);

create function public.finish_local_run(p_run uuid, p_ok boolean, p_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_run public.ai_runs%rowtype;
begin
  if not private.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  -- Только свой запуск и только бесплатный: платные закрывает сервер.
  update public.ai_runs set status = case when p_ok then 'done' else 'failed' end
    where id = p_run and owner_id = auth.uid() and provider = 'local' and status = 'running'
    returning * into v_run;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_text, '')) <> '' and v_run.conversation_id is not null then
    insert into public.messages (conversation_id, owner_id, role, content)
      values (v_run.conversation_id, v_run.owner_id, 'assistant', left(p_text, 30000));
  end if;
end;
$$;
revoke all on function public.finish_local_run(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.finish_local_run(uuid, boolean, text) to authenticated;
