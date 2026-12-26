-- Соцсеть: кто что видит, что можно подделать, жалобы и лимиты AI.
\o /dev/null
reset role;
\set ann '''a0000000-0000-0000-0000-000000000001'''
\set bob '''a0000000-0000-0000-0000-000000000002'''
\set eve '''a0000000-0000-0000-0000-000000000003'''
\set kid '''a0000000-0000-0000-0000-000000000004'''
\set mod '''a0000000-0000-0000-0000-000000000005'''
\set modsess '''cccccccc-cccc-cccc-cccc-cccccccccccc'''
update private.platform_settings set registration_open = true where id;
insert into auth.users (id, email, raw_user_meta_data)
  select id::uuid, name || '@s.test', jsonb_build_object('display_name', name, 'adult', name <> 'kid')
  from (values (:ann, 'ann'), (:bob, 'bob'), (:eve, 'eve'), (:kid, 'kid'), (:mod, 'mod')) as v (id, name);
insert into auth.mfa_factors (user_id, status) values (:mod, 'verified');
insert into auth.sessions (id, user_id) values (:modsess, :mod);
insert into public.platform_roles values (:mod, 'moderator');

-- == Посты ==
select t.login(:ann, 'aal1');
insert into public.posts (text, idea, ai, photos) values ('Первый', 'идея', true, array['a0000000-0000-0000-0000-000000000001/1.jpg']) returning id as post \gset
select t.fails($$insert into public.posts (text) values (' ')$$, 'empty_post', 'пустой пост');
select t.fails($$insert into public.posts (text, photos) values ('x', array['a0000000-0000-0000-0000-000000000002/1.jpg'])$$, 'not_allowed', 'чужое фото в своём посте');
select t.fails($$insert into public.posts (text, likes_count) values ('x', 999)$$, 'permission denied', 'накрутить лайки');
select t.fails($$insert into public.posts (text, author_id) values ('x', 'a0000000-0000-0000-0000-000000000002')$$, 'permission denied', 'пост от чужого имени');
select t.fails($$update public.posts set text = 'x' where true$$, 'permission denied', 'правка поста мимо функций');
insert into storage.objects (bucket_id, name) values ('photos', 'a0000000-0000-0000-0000-000000000001/1.jpg');
select t.fails($$insert into storage.objects (bucket_id, name) values ('photos', 'a0000000-0000-0000-0000-000000000002/1.jpg')$$, 'row-level security', 'файл в чужую папку');
select t.login(:kid, 'aal1');
select t.fails($$insert into public.posts (text) values ('x')$$, 'row-level security', 'без подтверждения 18+ писать нельзя');
select t.fails($$insert into storage.objects (bucket_id, name) values ('photos', 'a0000000-0000-0000-0000-000000000004/1.jpg')$$, 'row-level security', 'и загружать фото');
select t.ok(not (public.my_access() ->> 'adult')::boolean, 'возраст не подтверждён');
select public.confirm_adult();
insert into public.posts (text) values ('Мне 18');
select t.ok((public.my_access() ->> 'adult')::boolean, 'возраст подтверждён');

-- == Гость ==
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select t.ok(jsonb_array_length(public.feed()) = 2 and public.feed() -> 0 ->> 'text' = 'Мне 18', 'гость видит ленту, новое сверху');
select t.ok(jsonb_array_length(public.feed(p_ai => 'ai')) = 1 and jsonb_array_length(public.feed(p_ai => 'human')) = 1, 'фильтр AI');
select t.ok((select count(*) = 1 from storage.objects), 'гость видит фото открытого поста');
select t.fails($$insert into public.posts (text) values ('x')$$, 'permission denied', 'гость не пишет');
select t.fails($$insert into public.likes (post_id) values (gen_random_uuid())$$, 'permission denied', 'гость не лайкает');
select t.fails('select public.open_reports()', 'permission denied', 'гость и жалобы');

-- == Лайки, комментарии, «Сделать так же» ==
select t.login(:bob, 'aal1');
insert into public.likes (post_id) values (:'post');
select t.fails(format('insert into public.likes (post_id) values (%L)', :'post'), 'duplicate key', 'второй лайк');
insert into public.comments (post_id, text) values (:'post', 'Класс') returning id as comment \gset
insert into public.posts (text, remix_of) values ('Повтор', :'post');
select t.ok(public.feed(p_post => :'post') -> 0 @> '{"liked": true, "likes_count": 1, "comments_count": 1, "mine": false}', 'счётчики и мой лайк');
select t.ok(public.feed(p_author => :bob) -> 0 -> 'remix' ->> 'name' = 'ann', 'видно, по чьим мотивам');
select t.login(:eve, 'aal1');
delete from public.comments where id = :'comment';
delete from public.posts where id = :'post';
delete from public.likes where post_id = :'post';
select t.ok(public.feed(p_post => :'post') -> 0 @> '{"liked": false, "likes_count": 1, "comments_count": 1}', 'чужое не удалить');

-- == Закрытый профиль ==
select t.login(:ann, 'aal1');
update public.profiles set is_private = true, photo = 'a0000000-0000-0000-0000-000000000001/me.jpg' where id = :ann;
select t.fails($$update public.profiles set photo = 'a0000000-0000-0000-0000-000000000002/me.jpg' where id = 'a0000000-0000-0000-0000-000000000001'$$, 'not_allowed', 'чужой файл как своё фото');
select t.ok(jsonb_array_length(public.feed(p_author => :ann)) = 1, 'себя видно всегда');
select t.login(:bob, 'aal1');
select t.ok(jsonb_array_length(public.feed(p_post => :'post')) = 0 and (select count(*) = 0 from storage.objects), 'закрытые пост и фото не видны');
select t.ok(jsonb_array_length(public.post_comments(:'post')) = 0, 'и комментарии под ним');
select t.ok(public.feed(p_author => :bob) -> 0 ->> 'remix' is null, 'и ссылка на него');
select t.fails(format('insert into public.likes (post_id) values (%L)', :'post'), 'row-level security', 'и лайк по прямому адресу');
insert into public.follows (followee_id) values (:ann);
update public.follows set accepted = true where followee_id = :ann;
select t.ok(public.profile_card(:ann) @> '{"following": false, "visible": false}', 'сам себя не одобрит');
select t.fails($$insert into public.follows (followee_id, accepted) values ('a0000000-0000-0000-0000-000000000003', true)$$, 'permission denied', 'подписка сразу одобренной');
select t.login(:ann, 'aal1');
select t.ok(public.my_people() -> 'requests' -> 0 ->> 'name' = 'bob', 'заявка видна');
update public.follows set accepted = true where follower_id = :bob;
select t.login(:bob, 'aal1');
select t.ok(jsonb_array_length(public.feed(p_scope => 'following', p_author => :ann)) = 1 and (select count(*) = 1 from storage.objects), 'одобренный подписчик видит');

-- == Блокировка ==
select t.login(:ann, 'aal1');
insert into public.blocks (blocked_id) values (:bob);
update public.profiles set is_private = false where id = :ann;
select t.ok(public.my_people() -> 'blocked' -> 0 ->> 'name' = 'bob', 'список заблокированных');
select t.login(:bob, 'aal1');
select t.ok(public.profile_card(:ann) is null and jsonb_array_length(public.feed(p_author => :ann)) = 0, 'заблокированный не видит ни профиля, ни постов');
select t.fails($$insert into public.follows (followee_id) values ('a0000000-0000-0000-0000-000000000001')$$, 'not_allowed', 'и не подпишется');
select t.ok((select count(*) = 0 from public.blocks), 'и не узнает, кто заблокировал');
select t.login(:ann, 'aal1');
select t.ok(jsonb_array_length(public.feed(p_author => :bob)) = 0 and (public.profile_card(:bob) ->> 'blocked')::boolean, 'посты заблокированного скрыты');

-- == Жалобы и модерация ==
select t.login(:eve, 'aal1');
insert into public.reports (post_id, reason) values (:'post', 'fraud');
select t.fails(format('insert into public.reports (post_id, profile_id, reason) values (%L, %L, ''fraud'')', :'post', :ann), 'violates check', 'жалоба сразу на двоих');
select t.fails('select * from public.reports', 'permission denied', 'жалобы видит только модератор');
select t.fails('select public.open_reports()', 'not_allowed', 'обычный человек и список жалоб');
select t.fails(format('select public.set_ban(%L, true)', :ann), 'not_allowed', 'обычный человек блокирует');
select t.login(:mod, 'aal1', :modsess);
select t.fails('select public.open_reports()', 'not_allowed', 'модератор без второго фактора');
select t.login(:mod, 'aal2', :modsess);
select public.open_reports() -> 0 ->> 'id' as report \gset
select t.ok(public.open_reports() -> 0 @> '{"kind": "post", "author_name": "ann", "content": "Первый"}', 'модератор видит жалобу');
select t.fails(format('select public.set_ban(%L, true)', '11111111-1111-1111-1111-111111111111'), 'not_allowed', 'модератор блокирует владельца');
select public.resolve_report(:'report', 'ban');
select t.ok(jsonb_array_length(public.open_reports()) = 0, 'жалоба закрыта');
select t.login(:eve, 'aal1');
select t.ok(jsonb_array_length(public.feed(p_author => :ann)) = 0 and public.profile_card(:ann) is null, 'заблокированный модератором исчез');
select t.login(:ann, 'aal1');
select t.fails($$insert into public.posts (text) values ('x')$$, 'row-level security', 'и не пишет');
select t.login(:mod, 'aal2', :modsess);
select public.set_ban(:ann, false);
select t.login(:ann, 'aal1');
select t.ok((public.feed(p_author => :ann) -> 0 ->> 'hidden')::boolean, 'автор видит, что пост скрыт');

-- == AI для постов ==
select t.login(:eve, 'aal1');
select public.start_create_run(gen_random_uuid(), 'gemini', 1000) as run \gset
select t.ok(:'run'::jsonb ->> 'model_id' = 'gemini-3.5-flash-lite', 'пост делает быстрая модель');
select public.finish_own_run((:'run'::jsonb ->> 'run_id')::uuid, true, null);
select t.ok((select cost_usd = 0.0053 and status = 'done' from public.ai_runs where owner_id = :eve), 'без серверного ключа остаётся верхняя оценка');
select t.fails(format('select public.finish_own_run(%L, false, null)', :'run'::jsonb ->> 'run_id'), 'not_found', 'закрыть дважды');
select t.login(:bob, 'aal1');
select t.fails(format('select public.finish_own_run(%L, false, null)', :'run'::jsonb ->> 'run_id'), 'not_found', 'закрыть чужой запуск');
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select public.start_guest_run(repeat('a', 32), 'gemini', 1000) from generate_series(1, 3);
select t.fails($$select public.start_guest_run(repeat('a', 32), 'gemini', 1000)$$, 'guest_limit', 'три пробы гостя в день');
select t.fails($$select public.start_guest_run(md5(i::text), 'gemini', 1000) from generate_series(1, 200) as i$$, 'guest_limit', 'общий предел гостей');
select t.fails($$select public.start_guest_run(repeat('b', 32), 'gemini', 99999)$$, 'invalid_message', 'слишком длинный запрос');

-- == Удаление аккаунта ==
select t.login(:mod, 'aal2', :modsess);
select t.fails('select public.delete_account()', 'role_cannot_delete', 'модератор не удаляется, пока у него роль');
select t.login(:bob, 'aal1');
select public.delete_account();
reset role;
select t.ok(not exists (select 1 from auth.users where id = :bob) and not exists (select 1 from public.posts where author_id = :bob), 'аккаунт и посты удалены');
select t.ok((select likes_count = 0 and comments_count = 0 from public.posts where id = :'post'), 'его лайки и комментарии ушли из счётчиков');
insert into public.posts (author_id, text) select :eve, 'x' from generate_series(1, 50);
select t.fails($$insert into public.posts (author_id, text) values ('a0000000-0000-0000-0000-000000000003', 'x')$$, 'too_many', 'не больше 50 постов в день');
\o
\echo 'OK: соцсеть'
