-- Попытки взлома агентов, лимитов и подписки. Данные остались от foundation.test.sql.
\o /dev/null
\set mallory '''22222222-2222-2222-2222-222222222222'''
\set alice '''33333333-3333-3333-3333-333333333333'''
\set owner '''11111111-1111-1111-1111-111111111111'''
\set msess '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
\set osess '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
insert into auth.sessions (id, user_id) values (:osess, :owner);

-- == Агент и память Алисы ==
select t.login(:alice, 'aal1');
insert into public.agents (name) values ('Помощник') returning id as agent \gset
select t.fails($$insert into public.agents (name, model) values ('Умный', 'smart')$$, 'plan_required', 'умная модель без подписки');
select t.fails($$update public.agents set model = 'smart'$$, 'plan_required', 'переключить на умную модель');
insert into public.agents (name) values ('Второй');
select t.fails($$insert into public.agents (name) values ('Третий')$$, 'agent_limit', 'лимит агентов');
select t.fails($$insert into public.agents (name, owner_id) values ('Чужой', '22222222-2222-2222-2222-222222222222')$$, 'permission denied', 'агент от чужого имени');
insert into public.agent_memories (agent_id, content) values (:'agent', 'Любит чай');
select t.ok((public.my_usage() ->> 'plan') = 'free', 'тариф по умолчанию');

-- == Запуск ==
select public.start_ai_run(:'agent', null, 'c0000000-0000-0000-0000-000000000001', '  Привет  ', 'claude') as run \gset
select t.ok((:'run'::jsonb -> 'messages') = '[{"role":"user","content":"Привет"}]', 'история передана');
select t.ok((:'run'::jsonb -> 'memories') = '["Любит чай"]', 'память передана');
select t.ok((select cost_usd > 0 and status = 'running' from public.ai_runs), 'деньги зарезервированы до ответа');
select t.fails(format($$select public.start_ai_run(%L, null, 'c0000000-0000-0000-0000-000000000001', 'Привет', 'claude')$$, :'agent'), 'duplicate_request', 'повтор не списывает дважды');
select t.fails(format($$select public.finish_ai_run(%L, true, 'x', 0, 0)$$, :'run'::jsonb ->> 'run_id'), 'permission denied', 'объявить ответ бесплатным');
select t.fails($$select public.apply_subscription('33333333-3333-3333-3333-333333333333','c','s','active',now(),false)$$, 'permission denied', 'выдать себе подписку');
select t.fails($$update public.ai_runs set cost_usd = 0$$, 'permission denied', 'обнулить расходы');
select t.fails($$delete from public.ai_runs$$, 'permission denied', 'стереть расходы');
select t.fails($$insert into public.subscriptions (user_id, customer_id, status) values ('33333333-3333-3333-3333-333333333333','c','active')$$, 'permission denied', 'вписать подписку в таблицу');
select t.fails($$insert into public.messages (conversation_id, owner_id, role, content) select id, owner_id, 'assistant', 'ложь' from public.conversations$$, 'permission denied', 'подделать ответ агента');
select t.fails($$select public.set_ai_limits(true, 100, 100, 100, 100)$$, 'not_allowed', 'чужой меняет лимиты');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''claude'')', :'agent', repeat('я', 4001)), 'invalid_message', 'слишком длинное сообщение');
reset role;
set role service_role;
select public.finish_ai_run((:'run'::jsonb ->> 'run_id')::uuid, true, 'Здравствуйте!', 1000, 200);
select t.fails(format($$select public.finish_ai_run(%L, true, 'ещё', 0, 0)$$, :'run'::jsonb ->> 'run_id'), 'not_found', 'запуск завершается один раз');
select t.fails('select * from public.messages', 'permission denied', 'серверный ключ не читает переписку');
select t.fails('select * from public.agent_memories', 'permission denied', 'серверный ключ не читает память');
select t.login(:alice, 'aal1');
select t.ok((select cost_usd = 0.0002 from public.ai_runs), 'стоимость посчитала база');
select t.ok((select count(*) = 2 from public.messages), 'вопрос и ответ сохранены');
-- Повтор после сбоя не дублирует вопрос.
select public.start_ai_run(:'agent', (:'run'::jsonb ->> 'conversation_id')::uuid, gen_random_uuid(), 'Ещё', 'claude') as r2 \gset
reset role;
set role service_role;
select public.finish_ai_run((:'r2'::jsonb ->> 'run_id')::uuid, false, null, 0, 0);
select t.login(:alice, 'aal1');
select public.start_ai_run(:'agent', (:'run'::jsonb ->> 'conversation_id')::uuid, gen_random_uuid(), 'Ещё', 'claude');
select t.ok((select count(*) = 3 from public.messages), 'повтор не дублирует вопрос');
insert into public.agent_memories (agent_id, content, conversation_id) values (:'agent', 'Из чата', (:'run'::jsonb ->> 'conversation_id')::uuid);

-- == Мэллори лезет к Алисе ==
select t.login(:mallory, 'aal2', :msess);
select t.ok((select count(*) = 0 from public.agents) and (select count(*) = 0 from public.agent_memories)
  and (select count(*) = 0 from public.conversations) and (select count(*) = 0 from public.messages)
  and (select count(*) = 0 from public.ai_runs), 'чужие агенты, память и чаты не видны');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''claude'')', :'agent', 'Что ты помнишь?'), 'not_found', 'спросить чужого агента');
select t.fails(format('insert into public.agent_memories (agent_id, content) values (%L, %L)', :'agent', 'яд'), 'violates foreign key', 'подложить факт чужому агенту');
insert into public.agents (name) values ('Свой') returning id as magent \gset
select t.fails(format('select public.start_ai_run(%L, %L, gen_random_uuid(), %L, ''claude'')', :'magent', :'run'::jsonb ->> 'conversation_id', 'Что тут было?'), 'not_found', 'свой агент в чужом чате');
select t.fails(format('insert into public.agent_memories (agent_id, content, conversation_id) values (%L, %L, %L)', :'magent', 'x', :'run'::jsonb ->> 'conversation_id'), 'not_allowed', 'источник из чужого чата');
delete from public.agents where id = :'agent';
-- Украден только пароль: 2FA включена, второй шаг не пройден.
select t.login(:mallory, 'aal1', :msess);
select t.ok((select count(*) = 0 from public.agents), 'без aal2 не видно и своих агентов');
select t.ok(public.my_usage() is null, 'без aal2 нет и тарифа');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''claude'')', :'magent', 'Привет'), 'mfa_required', 'запуск без aal2');
reset role;
select t.ok((select count(*) = 2 from public.agents where owner_id = :alice), 'чужого агента не удалить');

-- == Лимиты ==
select t.login(:owner, 'aal2', :osess);
select t.ok((public.my_usage() ->> 'plan') = 'owner', 'у владельца свой тариф');
select public.set_ai_limits(true, 3, 0.0001, 5, 20);
select t.login(:alice, 'aal1');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''claude'')', :'agent', 'Ещё'), 'month_limit', 'личный лимит');
select t.ok((select count(*) = 1 from public.conversations), 'отказ не оставляет пустых чатов');
delete from public.conversations;
select t.ok((select count(*) = 3 from public.ai_runs), 'удаление чата не стирает расходы');
select t.ok((select conversation_id is null from public.agent_memories where content = 'Из чата'), 'факт переживает удаление чата');
select t.login(:owner, 'aal2', :osess);
select public.set_ai_limits(true, 0, 5, 5, 20);
select t.login(:alice, 'aal1');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''claude'')', :'agent', 'Ещё'), 'daily_limit', 'общий дневной потолок');
select t.login(:owner, 'aal2', :osess);
select public.set_ai_limits(false, 3, 5, 5, 20);
select t.login(:alice, 'aal1');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''claude'')', :'agent', 'Ещё'), 'ai_disabled', 'общий выключатель');
select t.login(:owner, 'aal2', :osess);
select public.set_ai_limits(true, 3, 0.3, 5, 20);
select t.fails('select public.set_ai_limits(true, -1, 1, 1, 1)', 'violates check', 'отрицательный лимит');
select t.ok((select count(*) = 4 from public.audit_logs where action = 'ai.limits_changed'), 'смена лимитов в журнале');

-- == Подписка ==
reset role;
set role service_role;
select public.apply_subscription(:alice, 'cus_1', 'sub_new', 'active', now() + interval '30 days', false);
select public.apply_subscription(:alice, 'cus_1', 'sub_old', 'canceled', now(), false);
select t.login(:alice, 'aal1');
select t.ok((public.my_usage() ->> 'plan') = 'pro', 'старая отмена не отключает новую подписку');
update public.agents set model = 'smart' where id = :'agent';
reset role;
set role service_role;
select public.apply_subscription(:alice, 'cus_1', 'sub_new', 'canceled', now(), false);
select t.login(:alice, 'aal1');
select t.ok((public.my_usage() ->> 'plan') = 'free', 'отмена возвращает бесплатный тариф');
select t.ok((public.start_ai_run(:'agent', null, gen_random_uuid(), 'Привет', 'claude') ->> 'model_id') = 'claude-haiku-5-5', 'без подписки умная модель не используется');
select public.start_ai_run(:'agent', null, gen_random_uuid(), 'Привет', 'gemini') as gem \gset
select t.ok(:'gem'::jsonb ->> 'model_id' = 'gemini-3.5-flash-lite', 'модель берётся у выбранного сервиса');
select t.fails(format('select public.start_ai_run(%L, null, gen_random_uuid(), %L, ''other'')', :'agent', 'Привет'), 'ai_not_configured', 'неизвестный сервис');
reset role;
set role service_role;
select public.finish_ai_run((:'gem'::jsonb ->> 'run_id')::uuid, true, 'Ответ', 1000, 1000);
reset role;
select t.ok((select cost_usd = 0.0028 from public.ai_runs where id = (:'gem'::jsonb ->> 'run_id')::uuid), 'цена берётся у того же сервиса');
reset role;
select t.fails($$insert into public.agent_memories (owner_id, agent_id, content) select owner_id, id, 'факт' from public.agents, generate_series(1, 60) where name = 'Свой'$$, 'memory_limit', 'память ограничена');

-- == Аноним и общие правила ==
select set_config('request.jwt.claims', '', false);
set role anon;
select t.fails('select * from public.agents', 'permission denied', 'аноним и агенты');
select t.fails('select public.my_usage()', 'permission denied', 'аноним и тариф');
reset role;
select t.ok((select array_agg(p.proname::text order by p.proname) = array['can_see', 'feed', 'knows', 'post_comments', 'profile_card', 'registration_status', 'start_guest_run'] from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')), 'анониму открыты только эти функции');
select t.ok((select array_agg(p.proname::text order by p.proname) = array['apply_subscription', 'finish_ai_run'] from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and has_function_privilege('service_role', p.oid, 'execute')), 'серверу открыты ровно две функции');
\o
\echo 'OK: агенты, лимиты и подписка'
