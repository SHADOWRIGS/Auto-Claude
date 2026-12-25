-- Попытки взлома фундамента. Любое нарушение останавливает скрипт с ошибкой.
\set ON_ERROR_STOP on
\o /dev/null
set client_min_messages = warning;

create schema t;
grant usage on schema t to public;

-- Войти как пользователь: роль API и claims, как их выставляет PostgREST.
create function t.login(p_user uuid, p_aal text, p_session uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'aal', p_aal, 'session_id', p_session, 'role', 'authenticated')::text, false);
  set role authenticated;
end $$;
create function t.ok(p_value boolean, p_name text) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAIL: %', p_name; end if; end $$;
-- Запрос обязан упасть, и именно с ожидаемым текстом.
create function t.fails(p_sql text, p_expect text, p_name text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm not like '%' || p_expect || '%' then raise exception 'FAIL: % (другая ошибка: %)', p_name, sqlerrm; end if;
    return;
  end;
  raise exception 'FAIL: % (запрос прошёл)', p_name;
end $$;
grant execute on all functions in schema t to public;

\set owner '''11111111-1111-1111-1111-111111111111'''
\set mallory '''22222222-2222-2222-2222-222222222222'''
\set alice '''33333333-3333-3333-3333-333333333333'''
\set sess '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''

-- == Регистрация закрыта с первой секунды ==
set role supabase_auth_admin;
select t.fails($$insert into auth.users (email) values ('first@evil.test')$$, 'registration_closed', 'первый встречный не регистрируется');
select t.fails($$insert into auth.users (raw_user_meta_data) values ('{}')$$, 'registration_closed', 'анонимный вход тоже закрыт');
reset role;

select private.configure_owner('  Owner@Nexora.test ') as code \gset
set role supabase_auth_admin;
select t.fails($$insert into auth.users (email) values ('owner@nexora.test')$$, 'registration_closed', 'почту владельца нельзя занять без кода');
select t.fails($$insert into auth.users (email, raw_user_meta_data) values ('owner@nexora.test', '{"setup_code":"guess"}')$$, 'registration_closed', 'неверный код');
select t.fails(format($$insert into auth.users (email, raw_user_meta_data) values ('first@evil.test', '{"setup_code":"%s"}')$$, :'code'), 'registration_closed', 'код не подходит к чужой почте');
insert into auth.users (id, email, raw_user_meta_data)
  values (:owner, 'owner@nexora.test', jsonb_build_object('setup_code', :'code', 'display_name', repeat('я', 200)));
reset role;
select t.ok((select not raw_user_meta_data ? 'setup_code' from auth.users where id = :owner), 'код вычищен из метаданных');
select t.ok((select setup_code_hash is null from private.owner_config), 'код одноразовый');
select t.ok((select char_length(display_name) = 80 from public.profiles where id = :owner), 'профиль создан, имя обрезано');
select t.ok((select count(*) = 0 from public.platform_roles), 'регистрация сама по себе прав не даёт');

-- == Активация владельца ==
insert into auth.sessions (id, user_id) values (:sess, :owner);
select t.login(:owner, 'aal1', :sess);
select t.fails('select public.claim_ownership()', 'mfa_required', 'активация без второго фактора');
select t.login(:owner, 'aal2', :sess);
select t.fails('select public.claim_ownership()', 'mfa_required', 'aal2 в токене без подключённого фактора');
reset role;
insert into auth.mfa_factors (user_id, status) values (:owner, 'verified');
select t.login(:owner, 'aal2', :sess);
select t.fails('select public.claim_ownership()', 'not_allowed', 'активация без подтверждённой почты');
reset role;
update auth.users set email_confirmed_at = now() where id = :owner;
select t.login(:owner, 'aal2', gen_random_uuid());
select t.fails('select public.claim_ownership()', 'mfa_required', 'активация из несуществующей сессии');
select t.login(:owner, 'aal2', :sess);
select t.ok((public.my_access() ->> 'can_claim')::boolean, 'владельцу предлагается активация');
select public.claim_ownership();
select t.ok((public.my_access() ->> 'is_owner')::boolean, 'владелец активирован');
select t.fails('select public.claim_ownership()', 'not_allowed', 'повторная активация');
reset role;
select t.fails($$select private.configure_owner('new@evil.test')$$, 'уже активирован', 'владельца нельзя перенастроить');

-- == Управление регистрацией ==
select t.login(:owner, 'aal2', :sess);
select t.fails('select public.set_registration(true)', 'backup_factor_required', 'открыть без запасного устройства');
select t.fails('select public.set_registration(null)', 'invalid_value', 'пустое значение');
reset role;
insert into auth.mfa_factors (user_id, status) values (:owner, 'unverified');
select t.login(:owner, 'aal2', :sess);
select t.fails('select public.set_registration(true)', 'backup_factor_required', 'неподтверждённое устройство не считается');
reset role;
update auth.mfa_factors set status = 'verified';
select t.login(:owner, 'aal1', :sess);
select t.fails('select public.set_registration(true)', 'not_allowed', 'владелец без второго шага');
select t.login(:owner, 'aal2', :sess);
select public.set_registration(true);
select t.ok(public.registration_status(), 'регистрация открыта');
set role supabase_auth_admin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values (:mallory, 'mallory@evil.test', now(), '{"role":"founder","is_owner":true}');
insert into auth.users (id, email, email_confirmed_at) values (:alice, 'alice@nexora.test', now());
select t.login(:owner, 'aal2', :sess);
select public.set_registration(false);
set role supabase_auth_admin;
select t.fails($$insert into auth.users (email) values ('late@evil.test')$$, 'registration_closed', 'после закрытия не пускает');

-- == Обычный пользователь атакует через API ==
reset role;
insert into auth.mfa_factors (user_id, status) values (:mallory, 'verified');
insert into auth.sessions (id, user_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', :mallory);
select t.login(:mallory, 'aal2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select t.ok((select count(*) = 1 from public.profiles), 'виден только свой профиль');
select t.ok((select count(*) = 0 from public.audit_logs), 'журнал не виден');
select t.ok((select count(*) = 0 from public.platform_roles), 'чужие роли не видны');
select t.ok(not (public.my_access() ->> 'is_owner')::boolean, 'метаданные прав не дают');
select t.fails('select public.claim_ownership()', 'not_allowed', 'захват платформы');
select t.fails('select public.set_registration(true)', 'not_allowed', 'чужой открывает регистрацию');
select t.fails('select public.owner_overview()', 'not_allowed', 'чужой читает панель');
select t.fails($$insert into public.platform_roles values ('22222222-2222-2222-2222-222222222222','moderator')$$, 'permission denied', 'выдать роль себе');
select t.fails($$insert into public.audit_logs (action) values ('fake')$$, 'permission denied', 'подделать журнал');
select t.fails($$update public.profiles set id = gen_random_uuid()$$, 'permission denied', 'сменить id профиля');
select t.fails('select * from private.owner_config', 'permission denied', 'прочитать почту владельца');
select t.fails($$select private.write_audit(null, 'fake')$$, 'permission denied', 'вызвать запись журнала');
select t.fails($$select private.configure_owner('mallory@evil.test')$$, 'permission denied', 'перенастроить владельца');
update public.profiles set display_name = 'взлом' where id = :alice;
reset role;
select t.ok((select display_name = '' from public.profiles where id = :alice), 'чужой профиль не изменён');

-- == Украден пароль при включённой 2FA ==
select t.login(:mallory, 'aal1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select t.ok((select count(*) = 0 from public.profiles), 'без aal2 не видно ни одной строки');
select t.ok(public.my_access() is null, 'без aal2 нет и сведений о доступе');
update public.profiles set display_name = 'взлом';
select t.login(:owner, 'aal1', :sess);
select t.ok((select count(*) = 0 from public.audit_logs), 'владелец без aal2 не видит журнал');
select t.ok((select count(*) = 0 from public.platform_roles), 'владелец без aal2 не видит роли');
reset role;
select t.ok((select display_name = '' from public.profiles where id = :mallory), 'без aal2 ничего не изменено');
select t.login(:alice, 'aal1');
select t.ok((select count(*) = 1 from public.profiles), 'аккаунт без 2FA работает с aal1');
update public.profiles set display_name = 'Алиса';
select t.ok((select display_name = 'Алиса' from public.profiles), 'своё имя менять можно');

-- == Аноним ==
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok(not public.registration_status(), 'аноним видит статус регистрации');
select t.fails('select * from public.profiles', 'permission denied', 'аноним и профили');
select t.fails('select public.my_access()', 'permission denied', 'аноним и доступ');
select t.fails('select public.claim_ownership()', 'permission denied', 'аноним и активация');
select t.fails('select private.is_owner()', 'permission denied', 'аноним и схема private');

-- == Журнал и владелец ==
reset role;
set role service_role;
select t.fails('delete from public.audit_logs', 'permission denied', 'service_role не стирает журнал');
reset role;
select t.fails('delete from public.audit_logs', 'append-only', 'журнал нельзя стереть');
select t.fails($$update public.audit_logs set action = 'x'$$, 'append-only', 'журнал нельзя переписать');
select t.fails('truncate public.audit_logs', 'append-only', 'журнал нельзя очистить');
select t.fails(format('delete from auth.users where id = %L', :owner), 'platform_roles', 'аккаунт владельца не удаляется молча');
select t.fails($$insert into public.platform_roles values ('33333333-3333-3333-3333-333333333333','founder')$$, 'single_founder', 'второй владелец невозможен');
select t.login(:owner, 'aal2', :sess);
select t.ok((select array_agg(action order by id) = array['owner.configured','user.registered','owner.activated','registration.opened','user.registered','user.registered','registration.closed'] from public.audit_logs), 'журнал полон, владелец его читает');
select t.ok((public.owner_overview() ->> 'user_count')::int = 3, 'число пользователей');
reset role;
delete from auth.sessions where id = :sess;
select t.login(:owner, 'aal2', :sess);
select t.fails('select public.set_registration(true)', 'not_allowed', 'отозванная сессия с живым токеном');
reset role;

-- == Общие правила для всех будущих миграций ==
select t.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(p.proconfig @> array['search_path=""'], false)), 'у security definer пустой search_path');
select t.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind = 'r' and not c.relrowsecurity), 'RLS включён везде');
select t.ok((select array_agg(p.proname::text order by p.proname) = array['registration_status'] from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')), 'анониму открыта ровно одна функция');
create function public.future_fn() returns int language sql as 'select 1';
create table public.future_table (id int);
select t.ok(not has_function_privilege('anon', 'public.future_fn()', 'execute')
  and not has_function_privilege('authenticated', 'public.future_fn()', 'execute')
  and not has_table_privilege('authenticated', 'public.future_table', 'select'), 'новые объекты закрыты по умолчанию');
\o
\echo 'OK: все проверки базы пройдены'
