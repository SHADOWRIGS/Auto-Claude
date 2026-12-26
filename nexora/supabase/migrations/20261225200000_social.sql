-- NEXORA, соцсеть: посты, фото, лайки, комментарии, подписки, блокировки, жалобы,
-- закрытый профиль, 18+, модерация, удаление аккаунта и AI для создания постов.

-- ---------------------------------------------------------------------------
-- 1. Таблицы
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column photo text check (char_length(photo) <= 200),
  add column is_private boolean not null default false,
  add column adult_at timestamptz,   -- человек подтвердил, что ему есть 18
  add column banned_at timestamptz;

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  text text not null default '' check (char_length(text) <= 2000),
  -- Исходная идея: с неё начинает тот, кто нажал «Сделать так же».
  idea text not null default '' check (char_length(idea) <= 300),
  -- Оформление плаката: заголовок и имена цветов и рисунка. Рисует его приложение.
  poster jsonb check (jsonb_typeof(poster) = 'object' and octet_length(poster::text) <= 1000),
  photos text[] not null default '{}' check (cardinality(photos) <= 4),
  ai boolean not null default false,
  remix_of uuid references public.posts (id) on delete set null,
  likes_count integer not null default 0,
  comments_count integer not null default 0,
  hidden_at timestamptz,             -- скрыт модератором
  created_at timestamptz not null default now()
);
create index posts_created on public.posts (created_at desc);
create index posts_author on public.posts (author_id, created_at desc);
create index posts_remix on public.posts (remix_of);
create index posts_photos on public.posts using gin (photos);

create table public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  primary key (post_id, user_id)
);
create index likes_user on public.likes (user_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 1000),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index comments_post on public.comments (post_id, created_at);
create index comments_author on public.comments (author_id, created_at);

create table public.follows (
  follower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee on public.follows (followee_id);

create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid default auth.uid() references public.profiles (id) on delete set null,
  post_id uuid references public.posts (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('children', 'fraud', 'fake', 'violence', 'adult', 'other')),
  note text not null default '' check (char_length(note) <= 500),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, comment_id, profile_id) = 1)
);
create index reports_open on public.reports (created_at) where resolved_at is null;
create index reports_reporter on public.reports (reporter_id, created_at);
create index reports_post on public.reports (post_id);
create index reports_comment on public.reports (comment_id);
create index reports_profile on public.reports (profile_id);

-- Пробы гостей без аккаунта. visitor — хеш адреса, сам адрес не хранится.
create table private.guest_runs (
  id bigint generated always as identity primary key,
  visitor text not null check (char_length(visitor) between 16 and 64),
  cost_usd numeric(12, 6) not null,
  created_at timestamptz not null default now()
);
create index guest_runs_created on private.guest_runs (created_at);

-- ---------------------------------------------------------------------------
-- 2. Кто что видит и может
-- ---------------------------------------------------------------------------
create function private.is_moderator()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.strong_session() and exists (
    select 1 from public.platform_roles where user_id = auth.uid() and role in ('founder', 'moderator')
  );
$$;

-- Писать может взрослый, не заблокированный человек.
create function private.can_act()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.mfa_ok() and exists (
    select 1 from public.profiles where id = auth.uid() and adult_at is not null and banned_at is null
  );
$$;

-- Имя и фото видны всем, кроме заблокированных в любую сторону.
create function private.knows(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and banned_at is null)
    and not exists (
      select 1 from public.blocks
      where (blocker_id = auth.uid() and blocked_id = p_user) or (blocker_id = p_user and blocked_id = auth.uid())
    );
$$;

-- Посты закрытого профиля видят он сам и одобренные подписчики.
create function private.can_see(p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.knows(p_author) and (
    p_author = auth.uid()
    or exists (select 1 from public.profiles where id = p_author and not is_private)
    or exists (select 1 from public.follows where follower_id = auth.uid() and followee_id = p_author and accepted)
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Триггеры
-- ---------------------------------------------------------------------------
create or replace function private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, adult_at)
  values (
    new.id,
    -- Google присылает имя в full_name.
    left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', '')), 80),
    case when new.raw_user_meta_data ->> 'adult' = 'true' then now() end
  );
  perform private.write_audit(new.id, 'user.registered');
  return new;
end;
$$;

-- Дневной предел на человека: аргументы — столбец автора и число.
create function private.limit_daily()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || tg_table_name, 3));
  execute format('select count(*) from public.%I where %I = $1 and created_at > now() - interval ''1 day''', tg_table_name, tg_argv[0])
    into v_count using v_user;
  if v_count >= tg_argv[1]::integer then
    raise exception 'too_many' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger posts_limit before insert on public.posts for each row execute function private.limit_daily('author_id', 50);
create trigger comments_limit before insert on public.comments for each row execute function private.limit_daily('author_id', 300);
create trigger reports_limit before insert on public.reports for each row execute function private.limit_daily('reporter_id', 50);
create trigger follows_limit before insert on public.follows for each row execute function private.limit_daily('follower_id', 200);

create function private.guard_post()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if btrim(new.text) = '' and new.poster is null and cardinality(new.photos) = 0 then
    raise exception 'empty_post' using errcode = '22023';
  end if;
  -- Только свои файлы: иначе чужое закрытое фото стало бы видно через этот пост.
  if exists (select 1 from unnest(new.photos) as path where path is null or path not like new.author_id::text || '/%') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if new.remix_of is not null and not exists (
    select 1 from public.posts where id = new.remix_of and hidden_at is null and private.can_see(author_id)
  ) then
    new.remix_of := null;
  end if;
  return new;
end;
$$;
create trigger posts_guard before insert on public.posts for each row execute function private.guard_post();

create function private.guard_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.photo is not null and new.photo not like new.id::text || '/%' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Профиль открыли: ждать одобрения больше незачем.
  if old.is_private and not new.is_private then
    update public.follows set accepted = true where followee_id = new.id and not accepted;
  end if;
  return new;
end;
$$;
create trigger profiles_guard before update on public.profiles for each row execute function private.guard_profile();

create function private.count_like()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.posts set likes_count = likes_count + 1 where id = new.post_id;
  else
    update public.posts set likes_count = likes_count - 1 where id = old.post_id;
  end if;
  return null;
end;
$$;
create trigger likes_count after insert or delete on public.likes for each row execute function private.count_like();

create function private.count_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_change integer := 0;
begin
  if tg_op <> 'INSERT' and old.hidden_at is null then v_change := v_change - 1; end if;
  if tg_op <> 'DELETE' and new.hidden_at is null then v_change := v_change + 1; end if;
  if v_change <> 0 then
    update public.posts set comments_count = comments_count + v_change where id = coalesce(new.post_id, old.post_id);
  end if;
  return null;
end;
$$;
create trigger comments_count after insert or delete or update of hidden_at on public.comments
  for each row execute function private.count_comment();

create function private.guard_follow()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.knows(new.followee_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  new.accepted := not (select is_private from public.profiles where id = new.followee_id);
  return new;
end;
$$;
create trigger follows_guard before insert on public.follows for each row execute function private.guard_follow();

create function private.block_unfollows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
    where (follower_id = new.blocker_id and followee_id = new.blocked_id)
       or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  return null;
end;
$$;
create trigger blocks_unfollow after insert on public.blocks for each row execute function private.block_unfollows();

-- ---------------------------------------------------------------------------
-- 4. Чтение
-- ---------------------------------------------------------------------------
-- Лента, страница автора и один пост. Права проверяет RLS: функция работает от имени читателя.
create function public.feed(
  p_scope text default 'all', p_ai text default 'all', p_author uuid default null, p_post uuid default null, p_before timestamptz default null)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.created_at desc), '[]') from (
    select p.id, p.text, p.idea, p.poster, p.photos, p.ai, p.created_at, p.likes_count, p.comments_count,
      p.hidden_at is not null as hidden,
      jsonb_build_object('id', a.id, 'name', a.display_name, 'photo', a.photo) as author,
      coalesce(p.author_id = auth.uid(), false) as mine,
      exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked,
      case when r.id is not null then jsonb_build_object('id', r.id, 'name', ra.display_name) end as remix
    from public.posts p
    join public.profiles a on a.id = p.author_id
    left join public.posts r on r.id = p.remix_of
    left join public.profiles ra on ra.id = r.author_id
    where (p_author is null or p.author_id = p_author)
      and (p_post is null or p.id = p_post)
      and (p_before is null or p.created_at < p_before)
      and (p_ai = 'all' or p.ai = (p_ai = 'ai'))
      and (p.hidden_at is null or p_author is not null or p_post is not null)
      and (p_scope <> 'following' or p.author_id = auth.uid() or exists (
        select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = p.author_id and f.accepted))
    order by p.created_at desc limit 12
  ) item;
$$;

create function public.post_comments(p_post uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.created_at), '[]') from (
    select c.id, c.text, c.created_at, coalesce(c.author_id = auth.uid(), false) as mine,
      jsonb_build_object('id', a.id, 'name', a.display_name, 'photo', a.photo) as author
    from public.comments c join public.profiles a on a.id = c.author_id
    where c.post_id = p_post and c.hidden_at is null
    order by c.created_at desc limit 200
  ) item;
$$;

create function public.profile_card(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.display_name, 'bio', p.bio, 'photo', p.photo, 'is_private', p.is_private,
    'me', coalesce(p.id = auth.uid(), false),
    'visible', private.can_see(p.id),
    'blocked', exists (select 1 from public.blocks where blocker_id = auth.uid() and blocked_id = p.id),
    'banned', p.banned_at is not null,
    'following', (select accepted from public.follows where follower_id = auth.uid() and followee_id = p.id),
    'followers_count', (select count(*) from public.follows where followee_id = p.id and accepted),
    'following_count', (select count(*) from public.follows where follower_id = p.id and accepted),
    'posts_count', (select count(*) from public.posts where author_id = p.id and hidden_at is null))
  from public.profiles p
  where p.id = p_user
    and (auth.uid() is null or private.mfa_ok())
    and (private.is_moderator() or p.id = auth.uid() or (p.banned_at is null
      and not exists (select 1 from public.blocks where blocker_id = p.id and blocked_id = auth.uid())));
$$;

-- Кто просится в подписчики и кого я заблокировал.
create function public.my_people()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.mfa_ok() then jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by f.created_at), '[]')
      from public.follows f join public.profiles p on p.id = f.follower_id
      where f.followee_id = auth.uid() and not f.accepted and p.banned_at is null),
    'blocked', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by b.created_at), '[]')
      from public.blocks b join public.profiles p on p.id = b.blocked_id where b.blocker_id = auth.uid())
  ) end;
$$;

create or replace function public.my_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.mfa_ok() then (select jsonb_build_object(
    'is_owner', private.is_owner(),
    'is_moderator', private.is_moderator(),
    'can_claim', private.can_claim(),
    'factor_count', private.verified_factor_count(auth.uid()),
    'adult', p.adult_at is not null,
    'banned', p.banned_at is not null,
    'name', p.display_name,
    'photo', p.photo
  ) from public.profiles p where p.id = auth.uid()) end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Действия
-- ---------------------------------------------------------------------------
create function public.confirm_adult()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  update public.profiles set adult_at = now() where id = auth.uid() and adult_at is null;
end;
$$;

create function public.delete_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  if exists (select 1 from public.platform_roles where user_id = auth.uid()) then
    raise exception 'role_cannot_delete' using errcode = '42501';
  end if;
  if exists (select 1 from public.subscriptions where user_id = auth.uid() and status in ('active', 'trialing', 'past_due')) then
    raise exception 'subscription_active' using errcode = '42501';
  end if;
  perform private.write_audit(auth.uid(), 'user.deleted');
  delete from auth.users where id = auth.uid();
end;
$$;

create function public.open_reports()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_moderator() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(item) order by item.reason <> 'children', item.created_at), '[]') from (
    select r.id, r.reason, r.note, r.created_at,
      case when r.post_id is not null then 'post' when r.comment_id is not null then 'comment' else 'profile' end as kind,
      coalesce(r.post_id, c.post_id) as post_id,
      a.id as author_id, a.display_name as author_name,
      left(coalesce(nullif(p.text, ''), p.poster ->> 'title', c.text, a.bio, ''), 300) as content
    from public.reports r
    left join public.posts p on p.id = r.post_id
    left join public.comments c on c.id = r.comment_id
    join public.profiles a on a.id = coalesce(p.author_id, c.author_id, r.profile_id)
    where r.resolved_at is null order by r.reason <> 'children', r.created_at limit 100
  ) item);
end;
$$;

create function public.set_ban(p_user uuid, p_banned boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_moderator() or p_banned is null
     or exists (select 1 from public.platform_roles where user_id = p_user) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.profiles set banned_at = case when p_banned then now() end where id = p_user;
  perform private.write_audit(auth.uid(), case when p_banned then 'user.banned' else 'user.unbanned' end, jsonb_build_object('user', p_user));
end;
$$;

-- Решение закрывает все жалобы на то же самое.
create function public.resolve_report(p_report uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_report public.reports%rowtype;
begin
  if not private.is_moderator() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('dismiss', 'hide', 'ban') then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  select * into v_report from public.reports where id = p_report and resolved_at is null for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_action <> 'dismiss' then
    update public.posts set hidden_at = now() where id = v_report.post_id;
    update public.comments set hidden_at = now() where id = v_report.comment_id;
  end if;
  if p_action = 'ban' then
    perform public.set_ban(coalesce(v_report.profile_id,
      (select author_id from public.posts where id = v_report.post_id),
      (select author_id from public.comments where id = v_report.comment_id)), true);
  end if;
  update public.reports set resolved_at = now()
    where resolved_at is null and (post_id = v_report.post_id or comment_id = v_report.comment_id or profile_id = v_report.profile_id);
  perform private.write_audit(auth.uid(), 'report.' || p_action, jsonb_build_object('report', p_report));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. AI для постов и помощника
-- ---------------------------------------------------------------------------
create or replace function private.today_spend()
returns numeric language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(cost_usd), 0) from public.ai_runs where created_at >= date_trunc('day', now()))
    + (select coalesce(sum(cost_usd), 0) from private.guest_runs where created_at >= date_trunc('day', now()));
$$;

-- Верхняя оценка стоимости одного запроса. p_bytes — длина запроса, токенов не бывает больше.
create function private.create_cost(p_provider text, p_bytes integer)
returns table (model_id text, max_tokens integer, reserve numeric) language plpgsql stable security definer set search_path = '' as $$
declare
  v_model private.ai_models%rowtype;
begin
  if p_bytes is null or p_bytes not between 1 and 20000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if not (select ai_enabled from private.platform_settings) then
    raise exception 'ai_disabled' using errcode = '42501';
  end if;
  select * into v_model from private.ai_models m where m.provider = p_provider and m.key = 'fast';
  if not found then
    raise exception 'ai_not_configured' using errcode = '22023';
  end if;
  return query select v_model.model_id, 2000, (p_bytes * v_model.input_usd + 2000 * v_model.output_usd) / 1000000;
end;
$$;

create function public.start_create_run(p_client_id uuid, p_provider text, p_bytes integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_settings private.platform_settings%rowtype;
  v_cost record;
  v_run uuid;
begin
  if not private.can_act() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_settings from private.platform_settings for update;
  select * into v_cost from private.create_cost(p_provider, p_bytes);
  if private.month_spend(v_user) + v_cost.reserve > (select monthly_usd from private.plans where key = private.plan_of(v_user)) then
    raise exception 'month_limit' using errcode = '42501';
  end if;
  if private.today_spend() + v_cost.reserve > v_settings.ai_daily_usd then
    raise exception 'daily_limit' using errcode = '42501';
  end if;
  insert into public.ai_runs (owner_id, client_id, provider, model, cost_usd)
    values (v_user, p_client_id, p_provider, 'fast', v_cost.reserve) returning id into v_run;
  return jsonb_build_object('run_id', v_run, 'model_id', v_cost.model_id, 'max_tokens', v_cost.max_tokens);
end;
$$;

-- Проба до регистрации: три раза в день с одного адреса и не больше $0.30 в день на всех.
create function public.start_guest_run(p_visitor text, p_provider text, p_bytes integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_settings private.platform_settings%rowtype;
  v_cost record;
begin
  select * into v_settings from private.platform_settings for update;
  select * into v_cost from private.create_cost(p_provider, p_bytes);
  if (select count(*) from private.guest_runs where visitor = p_visitor and created_at > now() - interval '1 day') >= 3
     or (select coalesce(sum(cost_usd), 0) from private.guest_runs where created_at >= date_trunc('day', now())) + v_cost.reserve > 0.30
     or private.today_spend() + v_cost.reserve > v_settings.ai_daily_usd then
    raise exception 'guest_limit' using errcode = '42501';
  end if;
  insert into private.guest_runs (visitor, cost_usd) values (p_visitor, v_cost.reserve);
  return jsonb_build_object('model_id', v_cost.model_id, 'max_tokens', v_cost.max_tokens);
end;
$$;

-- Закрывает свой запуск без серверного ключа. Стоимость остаётся верхней оценкой:
-- уменьшить её человек не может, поэтому лимит так не обойти.
create function public.finish_own_run(p_run uuid, p_ok boolean, p_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_run public.ai_runs%rowtype;
begin
  if not private.mfa_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  update public.ai_runs set status = case when p_ok then 'done' else 'failed' end
    where id = p_run and owner_id = auth.uid() and status = 'running' returning * into v_run;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_text, '')) <> '' and v_run.conversation_id is not null then
    insert into public.messages (conversation_id, owner_id, role, content)
      values (v_run.conversation_id, v_run.owner_id, 'assistant', left(p_text, 30000));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. RLS
-- ---------------------------------------------------------------------------
alter table private.guest_runs enable row level security;
do $$
declare t text;
begin
  foreach t in array array['posts', 'likes', 'comments', 'follows', 'blocks', 'reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated
      using ((select private.mfa_ok())) with check ((select private.mfa_ok()))', t);
  end loop;
end $$;

create policy profiles_select_known on public.profiles for select to anon, authenticated using (private.knows(id));

create policy posts_select on public.posts for select to anon, authenticated
  using (hidden_at is null and private.can_see(author_id));
create policy posts_select_own on public.posts for select to authenticated
  using (author_id = (select auth.uid()) or (select private.is_moderator()));
create policy posts_insert on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()) and (select private.can_act()));
create policy posts_delete on public.posts for delete to authenticated using (author_id = (select auth.uid()));

create policy likes_own on public.likes for select to authenticated using (user_id = (select auth.uid()));
create policy likes_insert on public.likes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.can_act()) and exists (select 1 from public.posts where id = post_id));
create policy likes_delete on public.likes for delete to authenticated using (user_id = (select auth.uid()));

create policy comments_select on public.comments for select to anon, authenticated
  using (hidden_at is null and private.knows(author_id) and exists (select 1 from public.posts where id = post_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and (select private.can_act()) and exists (select 1 from public.posts where id = post_id));
-- Лишнее под своим постом убирает и его автор.
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = (select auth.uid()) or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));

create policy follows_select on public.follows for select to authenticated
  using ((select auth.uid()) in (follower_id, followee_id));
create policy follows_insert on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and (select private.can_act()));
create policy follows_accept on public.follows for update to authenticated
  using (followee_id = (select auth.uid())) with check (followee_id = (select auth.uid()));
create policy follows_delete on public.follows for delete to authenticated
  using ((select auth.uid()) in (follower_id, followee_id));

create policy blocks_own on public.blocks for all to authenticated
  using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));

create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and (select private.can_act()));

-- ---------------------------------------------------------------------------
-- 8. Фото. Хранилище закрытое: файл виден тому, кому виден пост или профиль с ним.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', false, 3145728, array['image/jpeg', 'image/webp', 'image/png']);

create function private.can_upload()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_act() and (
    select count(*) < 500 from storage.objects where bucket_id = 'photos' and name like auth.uid()::text || '/%');
$$;

create policy photos_select on storage.objects for select to anon, authenticated using (
  bucket_id = 'photos' and (
    exists (select 1 from public.posts where photos @> array[name])
    or exists (select 1 from public.profiles where photo = name)
  ));
create policy photos_select_own on storage.objects for select to authenticated
  using (bucket_id = 'photos' and name like (select auth.uid())::text || '/%');
create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and name like (select auth.uid())::text || '/%' and (select private.can_upload()));
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and name like (select auth.uid())::text || '/%');

-- ---------------------------------------------------------------------------
-- 9. Права
-- ---------------------------------------------------------------------------
revoke all on public.posts, public.likes, public.comments, public.follows, public.blocks, public.reports, private.guest_runs
  from public, anon, authenticated, service_role;
revoke all on all sequences in schema public, private from public, anon, authenticated, service_role;

-- adult_at и banned_at наружу не выходят.
revoke select on public.profiles from authenticated;
grant select (id, display_name, bio, photo, is_private, created_at) on public.profiles to anon, authenticated;
grant update (photo, is_private) on public.profiles to authenticated;

grant select on public.posts, public.likes, public.comments, public.follows to anon, authenticated;
grant insert (text, idea, poster, photos, ai, remix_of), delete on public.posts to authenticated;
grant insert (post_id), delete on public.likes to authenticated;
grant insert (post_id, text), delete on public.comments to authenticated;
grant insert (followee_id), update (accepted), delete on public.follows to authenticated;
grant select, insert (blocked_id), delete on public.blocks to authenticated;
grant insert (post_id, comment_id, profile_id, reason, note) on public.reports to authenticated;

revoke all on function private.is_moderator(), private.can_act(), private.knows(uuid), private.can_see(uuid), private.can_upload(),
  private.limit_daily(), private.guard_post(), private.guard_profile(), private.count_like(), private.count_comment(),
  private.guard_follow(), private.block_unfollows(), private.create_cost(text, integer),
  public.feed(text, text, uuid, uuid, timestamptz), public.post_comments(uuid), public.profile_card(uuid), public.my_people(),
  public.confirm_adult(), public.delete_account(), public.open_reports(), public.set_ban(uuid, boolean), public.resolve_report(uuid, text),
  public.start_create_run(uuid, text, integer), public.start_guest_run(text, text, integer), public.finish_own_run(uuid, boolean, text)
  from public, anon, authenticated, service_role;

grant usage on schema private to anon;
grant execute on function private.knows(uuid), private.can_see(uuid) to anon, authenticated;
grant execute on function private.is_moderator(), private.can_act(), private.can_upload() to authenticated;
grant execute on function public.feed(text, text, uuid, uuid, timestamptz), public.post_comments(uuid), public.profile_card(uuid),
  public.start_guest_run(text, text, integer) to anon, authenticated;
grant execute on function public.my_people(), public.confirm_adult(), public.delete_account(), public.open_reports(),
  public.set_ban(uuid, boolean), public.resolve_report(uuid, text), public.start_create_run(uuid, text, integer),
  public.finish_own_run(uuid, boolean, text) to authenticated;
