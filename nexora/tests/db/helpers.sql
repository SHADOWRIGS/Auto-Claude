-- Общие помощники тестов. Любое нарушение останавливает скрипт с ошибкой.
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

