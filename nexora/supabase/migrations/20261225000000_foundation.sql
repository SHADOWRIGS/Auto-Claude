-- NEXORA, этап 1 «Фундамент».
-- Правила доступа живут в базе: к API Supabase можно обратиться напрямую, минуя сайт.

-- ---------------------------------------------------------------------------
-- 0. Права по умолчанию
-- ---------------------------------------------------------------------------
-- Supabase по умолчанию открывает новые таблицы и функции ролям API. Отключаем:
-- каждое право ниже выдаётся явно.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated, service_role;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;

-- Схема не входит в список опубликованных через API.
create schema private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- 1. Таблицы
-- ---------------------------------------------------------------------------
create table private.owner_config (
  id boolean primary key default true check (id),
  owner_email text not null check (owner_email = lower(btrim(owner_email)) and position('@' in owner_email) > 1),
  setup_code_hash bytea,           -- null: код уже использован
  registered_user_id uuid,         -- аккаунт, созданный по этому коду
  configured_at timestamptz not null default now()
);

create table private.platform_settings (
  id boolean primary key default true check (id),
  registration_open boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into private.platform_settings default values;

-- Только повышенные роли: нет строки — обычный пользователь.
create table public.platform_roles (
  user_id uuid primary key references auth.users (id) on delete restrict,
  role text not null check (role in ('founder', 'moderator')),
  granted_at timestamptz not null default now()
);
create unique index platform_roles_single_founder on public.platform_roles (role) where role = 'founder';

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

-- actor_id намеренно без внешнего ключа: запись переживает удаление аккаунта.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  details jsonb not null default '{}'::jsonb
);
create index audit_logs_created_at on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Внутренние функции
-- ---------------------------------------------------------------------------
create function private.write_audit(p_actor uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, action, details) values (p_actor, p_action, p_details);
$$;

create function private.audit_is_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_no_change before update or delete on public.audit_logs
  for each row execute function private.audit_is_append_only();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function private.audit_is_append_only();

create function private.verified_factor_count(p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from auth.mfa_factors f
  where f.user_id = p_user and f.status::text = 'verified';
$$;

-- Аккаунт без 2FA проходит с aal1; аккаунт с 2FA — только после второго фактора.
create function private.mfa_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or private.verified_factor_count(auth.uid()) = 0);
$$;

-- Сильный вход: aal2, второй фактор всё ещё подключён, сессия не отозвана.
-- Проверка сессии нужна потому, что JWT живёт до часа и после выхода.
create function private.strong_session()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and private.verified_factor_count(auth.uid()) > 0
    and exists (
      select 1 from auth.sessions s
      where s.id::text = auth.jwt() ->> 'session_id'
        and s.user_id = auth.uid()
        and (s.not_after is null or s.not_after > now())
    );
$$;

create function private.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.strong_session() and exists (
    select 1 from public.platform_roles r where r.user_id = auth.uid() and r.role = 'founder'
  );
$$;

-- Запускается только из SQL Editor. Возвращает одноразовый код, с которым
-- владелец регистрируется, пока регистрация закрыта. Без кода посторонний мог бы
-- заранее занять почту владельца своим паролем.
create function private.configure_owner(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_code text := gen_random_uuid()::text;
begin
  if exists (select 1 from public.platform_roles where role = 'founder') then
    raise exception 'Владелец уже активирован';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Аккаунт с этой почтой уже есть. Удалите его в Authentication > Users и повторите';
  end if;
  insert into private.owner_config (owner_email, setup_code_hash)
  values (v_email, sha256(convert_to(v_code, 'UTF8')))
  on conflict (id) do update
    set owner_email = excluded.owner_email, setup_code_hash = excluded.setup_code_hash,
        registered_user_id = null, configured_at = now();
  perform private.write_audit(null, 'owner.configured');
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Регистрация
-- ---------------------------------------------------------------------------
create function private.guard_registration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_code text := new.raw_user_meta_data ->> 'setup_code';
  v_config private.owner_config%rowtype;
begin
  -- Код не должен остаться в метаданных: они попадают в JWT.
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'setup_code';

  select * into v_config from private.owner_config for update;

  -- Почта владельца до активации доступна только по коду, даже при открытой регистрации.
  if v_config.owner_email = lower(new.email)
     and not exists (select 1 from public.platform_roles where role = 'founder') then
    if v_code is not null and v_config.setup_code_hash = sha256(convert_to(v_code, 'UTF8')) then
      update private.owner_config set setup_code_hash = null, registered_user_id = new.id;
      return new;
    end if;
    raise exception 'registration_closed' using errcode = '42501';
  end if;

  if not coalesce((select registration_open from private.platform_settings), false) then
    raise exception 'registration_closed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger nexora_guard_registration before insert on auth.users
  for each row execute function private.guard_registration();

create function private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80));
  perform private.write_audit(new.id, 'user.registered');
  return new;
end;
$$;

create trigger nexora_create_profile after insert on auth.users
  for each row execute function private.create_profile();

-- ---------------------------------------------------------------------------
-- 4. Функции, доступные через API
-- ---------------------------------------------------------------------------
create function public.registration_status()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select registration_open from private.platform_settings), false);
$$;

create function private.can_claim()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.owner_config c join auth.users u on u.id = c.registered_user_id
    where u.id = auth.uid() and lower(u.email) = c.owner_email and u.email_confirmed_at is not null
  ) and not exists (select 1 from public.platform_roles where role = 'founder');
$$;

create function public.my_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.mfa_ok() then jsonb_build_object(
    'is_owner', private.is_owner(),
    'can_claim', private.can_claim(),
    'factor_count', private.verified_factor_count(auth.uid())
  ) end;
$$;

create function public.claim_ownership()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.strong_session() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  perform 1 from private.owner_config for update;
  if not private.can_claim() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.platform_roles (user_id, role) values (auth.uid(), 'founder');
  perform private.write_audit(auth.uid(), 'owner.activated');
end;
$$;

create function public.set_registration(p_open boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_open is null then
    raise exception 'invalid_value' using errcode = '22004';
  end if;
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Закрыть можно всегда, открыть — только с запасным устройством:
  -- резервных кодов у Supabase TOTP нет, потеря телефона оставит сеть без управления.
  if p_open and private.verified_factor_count(auth.uid()) < 2 then
    raise exception 'backup_factor_required' using errcode = '42501';
  end if;
  update private.platform_settings
    set registration_open = p_open, updated_at = now(), updated_by = auth.uid()
    where registration_open is distinct from p_open;
  if found then
    perform private.write_audit(auth.uid(), case when p_open then 'registration.opened' else 'registration.closed' end);
  end if;
  return p_open;
end;
$$;

create function public.owner_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'registration_open', (select registration_open from private.platform_settings),
    'user_count', (select count(*) from public.profiles),
    'factor_count', private.verified_factor_count(auth.uid())
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------------
alter table private.owner_config enable row level security;
alter table private.platform_settings enable row level security;
alter table public.platform_roles enable row level security;
alter table public.profiles enable row level security;
alter table public.audit_logs enable row level security;

create policy mfa_required on public.profiles as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy mfa_required on public.platform_roles as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));
create policy roles_select_own on public.platform_roles for select to authenticated
  using (user_id = (select auth.uid()));

create policy audit_select_owner on public.audit_logs for select to authenticated
  using ((select private.is_owner()));

-- ---------------------------------------------------------------------------
-- 6. Права: сначала отозвать всё, затем выдать поимённо
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public, private from public, anon, authenticated, service_role;
revoke all on all sequences in schema public, private from public, anon, authenticated, service_role;
revoke all on all functions in schema public, private from public, anon, authenticated, service_role;

grant select on public.profiles, public.platform_roles, public.audit_logs to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant execute on function public.registration_status() to anon, authenticated;
grant execute on function public.my_access(), public.claim_ownership(),
  public.set_registration(boolean), public.owner_overview() to authenticated;

-- Политики выполняются от имени вызывающего, поэтому ему нужны две функции проверки.
grant usage on schema private to authenticated;
grant execute on function private.mfa_ok(), private.is_owner() to authenticated;
