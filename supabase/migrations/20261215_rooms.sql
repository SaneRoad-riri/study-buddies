-- Rooms: many named rooms instead of one squad. Each room has its own chat, call, leaderboard,
-- schedule, focus wall, subjects, quotes and theme. Notes, decks and quizzes are shared with one
-- room (room_id) or private (room_id null). The old squad becomes "Riri's Room".
-- Written to stay compatible with the previous site build: room_id defaults to your current room,
-- profiles.member stays true for anyone in a room, and join_squad/new_invite_code still work.

-- ---------------------------------------------------------------- backup
-- A copy of every table this migration changes, kept in a schema the site can't read.
create schema if not exists backup_20261215;
revoke all on schema backup_20261215 from public, anon, authenticated;
create table backup_20261215.profiles as table public.profiles;
create table backup_20261215.squad as table public.squad;
create table backup_20261215.messages as table public.messages;
create table backup_20261215.message_reactions as table public.message_reactions;
create table backup_20261215.events as table public.events;
create table backup_20261215.focus_posts as table public.focus_posts;
create table backup_20261215.focus_cheers as table public.focus_cheers;
create table backup_20261215.notes as table public.notes;
create table backup_20261215.decks as table public.decks;
create table backup_20261215.quizzes as table public.quizzes;
create table backup_20261215.subjects as table public.subjects;
create table backup_20261215.profile_subjects as table public.profile_subjects;
create table backup_20261215.daily_quotes as table public.daily_quotes;
create table backup_20261215.theme_media as table public.theme_media;
create table backup_20261215.site_theme as table public.site_theme;

-- ---------------------------------------------------------------- tables
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  description text check (char_length(description) <= 160),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  join_mode text not null default 'invite' check (join_mode in ('invite', 'password', 'open')),
  invite_code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  password_hash text,
  created_at timestamptz not null default now()
);
create index rooms_owner_idx on public.rooms (owner_id);

create table public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  chat_read_at timestamptz,
  primary key (room_id, user_id)
);
create index room_members_user_idx on public.room_members (user_id);

-- wrong-password tries, for rate limiting (no policies: only the rpcs touch it)
create table public.room_join_attempts (
  user_id uuid not null,
  room_id uuid not null,
  at timestamptz not null default now()
);
create index room_join_attempts_idx on public.room_join_attempts (user_id, at);

alter table public.profiles add column current_room uuid references public.rooms(id) on delete set null;

-- ---------------------------------------------------------------- helpers
create or replace function public.in_room(r uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select r is not null and exists (select 1 from public.room_members m where m.room_id = r and m.user_id = (select auth.uid()));
$$;

create or replace function public.room_role(r uuid) returns text
language sql stable security definer set search_path to '' as $$
  select m.role from public.room_members m where m.room_id = r and m.user_id = (select auth.uid());
$$;

create or replace function public.is_room_admin(r uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(public.room_role(r) in ('owner', 'admin'), false);
$$;

create or replace function public.shares_room(other uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select other = (select auth.uid()) or exists (
    select 1 from public.room_members a join public.room_members b on b.room_id = a.room_id
    where a.user_id = (select auth.uid()) and b.user_id = other);
$$;

-- "in at least one room" (was: in the squad)
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.room_members m where m.user_id = (select auth.uid()));
$$;

-- the room new things go to when the page doesn't say: the room you have open, else your oldest room
create or replace function public.default_room() returns uuid
language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select p.current_room from public.profiles p join public.room_members m on m.room_id = p.current_room and m.user_id = p.id where p.id = (select auth.uid())),
    (select m.room_id from public.room_members m where m.user_id = (select auth.uid()) order by m.joined_at limit 1));
$$;

-- keeps the old "member" flag true for anyone in a room
create or replace function public.room_members_sync() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set member = true where id = new.user_id and not member;
  else
    update public.profiles set member = exists (select 1 from public.room_members where user_id = old.user_id) where id = old.user_id;
    update public.profiles set current_room = null where id = old.user_id and current_room = old.room_id;
  end if;
  return null;
end $$;
create trigger room_members_sync after insert or delete on public.room_members for each row execute function public.room_members_sync();

-- ---------------------------------------------------------------- the squad becomes the first room
do $$
declare
  rid uuid;
  owner uuid := (select id from public.profiles where is_admin order by created_at limit 1);
begin
  if owner is null then owner := (select id from public.profiles order by created_at limit 1); end if;
  if owner is null then return; end if;
  insert into public.rooms (name, owner_id, join_mode, invite_code)
    values ('Riri''s Room', owner, 'invite', coalesce((select invite_code from public.squad where id = 1), upper(substr(md5(random()::text), 1, 8))))
    returning id into rid;
  insert into public.room_members (room_id, user_id, role, joined_at, chat_read_at)
    select rid, p.id, case when p.id = owner then 'owner' when p.is_admin then 'admin' else 'member' end, p.created_at, p.chat_read_at
    from public.profiles p where p.member;
  update public.profiles set current_room = rid where member;
  perform set_config('rooms.first', rid::text, true);
end $$;

-- ---------------------------------------------------------------- room_id on room things
alter table public.messages add column room_id uuid references public.rooms(id) on delete cascade;
alter table public.events add column room_id uuid references public.rooms(id) on delete cascade;
alter table public.focus_posts add column room_id uuid references public.rooms(id) on delete cascade;
alter table public.subjects add column room_id uuid references public.rooms(id) on delete cascade;
alter table public.daily_quotes add column room_id uuid references public.rooms(id) on delete cascade;
alter table public.daily_quotes add column created_by uuid references public.profiles(id) on delete set null default auth.uid();
alter table public.theme_media add column room_id uuid references public.rooms(id) on delete cascade;
alter table public.site_theme add column room_id uuid references public.rooms(id) on delete cascade;
-- shared with a room, or private when empty
alter table public.notes add column room_id uuid references public.rooms(id) on delete set null;
alter table public.decks add column room_id uuid references public.rooms(id) on delete set null;
alter table public.quizzes add column room_id uuid references public.rooms(id) on delete set null;

update public.messages set room_id = current_setting('rooms.first')::uuid;
update public.events set room_id = current_setting('rooms.first')::uuid;
update public.focus_posts set room_id = current_setting('rooms.first')::uuid;
update public.subjects set room_id = current_setting('rooms.first')::uuid;
update public.daily_quotes set room_id = current_setting('rooms.first')::uuid;
update public.theme_media set room_id = current_setting('rooms.first')::uuid;
update public.site_theme set room_id = current_setting('rooms.first')::uuid;
update public.notes set room_id = current_setting('rooms.first')::uuid;
update public.decks set room_id = current_setting('rooms.first')::uuid;
update public.quizzes set room_id = current_setting('rooms.first')::uuid;

alter table public.messages alter column room_id set default public.default_room(), alter column room_id set not null;
alter table public.events alter column room_id set default public.default_room(), alter column room_id set not null;
alter table public.focus_posts alter column room_id set default public.default_room(), alter column room_id set not null;
alter table public.subjects alter column room_id set default public.default_room(), alter column room_id set not null;
alter table public.daily_quotes alter column room_id set default public.default_room(), alter column room_id set not null;
alter table public.theme_media alter column room_id set default public.default_room(), alter column room_id set not null;
alter table public.site_theme alter column room_id set not null;
alter table public.site_theme drop constraint site_theme_id_check;
alter table public.site_theme add constraint site_theme_room_key unique (room_id);
create sequence public.site_theme_id_seq as smallint owned by public.site_theme.id;
select setval('public.site_theme_id_seq', coalesce((select max(id) from public.site_theme), 1));
alter table public.site_theme alter column id set default nextval('public.site_theme_id_seq');
alter table public.notes alter column room_id set default public.default_room();
alter table public.decks alter column room_id set default public.default_room();
alter table public.quizzes alter column room_id set default public.default_room();

create index messages_room_created_idx on public.messages (room_id, created_at desc);
create index events_room_idx on public.events (room_id, starts_at);
create index focus_posts_room_idx on public.focus_posts (room_id, created_at desc);
create index notes_room_idx on public.notes (room_id);
create index decks_room_idx on public.decks (room_id);
create index quizzes_room_idx on public.quizzes (room_id);
create index daily_quotes_room_idx on public.daily_quotes (room_id);
create index theme_media_room_idx on public.theme_media (room_id);
drop index public.subjects_name_ci;
create unique index subjects_room_name_ci on public.subjects (room_id, lower(btrim(name)));

-- ---------------------------------------------------------------- security rules
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_join_attempts enable row level security;

-- rooms: members read (never the password hash or invite code: those go through rpcs); writes only via rpcs
revoke all on public.rooms from anon, authenticated;
grant select (id, name, description, owner_id, join_mode, created_at) on public.rooms to authenticated;
create policy "members see their rooms" on public.rooms for select to authenticated using (public.in_room(id));

revoke all on public.room_members from anon, authenticated;
grant select on public.room_members to authenticated;
grant update (chat_read_at) on public.room_members to authenticated;
create policy "members see room members" on public.room_members for select to authenticated using (public.in_room(room_id));
create policy "own read marker" on public.room_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.room_join_attempts from anon, authenticated;

-- profiles: yourself and people who share a room with you
drop policy "Members see profiles; everyone sees own" on public.profiles;
create policy "see people in your rooms" on public.profiles for select to authenticated using (public.shares_room(id));
grant update (current_room) on public.profiles to authenticated;
grant update (room_id) on public.notes, public.decks, public.quizzes to authenticated;
-- also fixes an older gap: editing a note's file link was refused
grant update (file_url) on public.notes to authenticated;

-- messages + reactions
drop policy "members read" on public.messages;
drop policy "own edit" on public.messages;
drop policy "own insert" on public.messages;
create policy "room members read" on public.messages for select to authenticated using (public.in_room(room_id));
create policy "own insert" on public.messages for insert to authenticated with check (user_id = (select auth.uid()) and public.in_room(room_id));
create policy "own edit" on public.messages for update to authenticated using (user_id = (select auth.uid()) and public.in_room(room_id)) with check (user_id = (select auth.uid()) and public.in_room(room_id));
drop policy "members read" on public.message_reactions;
drop policy "own add" on public.message_reactions;
create policy "room members read" on public.message_reactions for select to authenticated using (exists (select 1 from public.messages m where m.id = message_id));
create policy "own add" on public.message_reactions for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.messages m where m.id = message_id));

-- events
drop policy "members read" on public.events;
drop policy "own insert" on public.events;
drop policy "own update" on public.events;
create policy "room members read" on public.events for select to authenticated using (public.in_room(room_id));
create policy "own insert" on public.events for insert to authenticated with check (owner_id = (select auth.uid()) and public.in_room(room_id));
create policy "own update" on public.events for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and public.in_room(room_id));

-- focus wall
drop policy "members read focus" on public.focus_posts;
drop policy "own focus insert" on public.focus_posts;
drop policy "own focus update" on public.focus_posts;
create policy "room members read focus" on public.focus_posts for select to authenticated using (public.in_room(room_id));
create policy "own focus insert" on public.focus_posts for insert to authenticated with check (user_id = (select auth.uid()) and public.in_room(room_id));
create policy "own focus update" on public.focus_posts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.in_room(room_id));
drop policy "members read cheers" on public.focus_cheers;
drop policy "own cheer insert" on public.focus_cheers;
create policy "room members read cheers" on public.focus_cheers for select to authenticated using (exists (select 1 from public.focus_posts f where f.id = post_id));
create policy "own cheer insert" on public.focus_cheers for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.focus_posts f where f.id = post_id));

-- notes, decks, quizzes: yours, or shared with a room you're in
drop policy "members read" on public.notes;
drop policy "own insert" on public.notes;
drop policy "own update" on public.notes;
create policy "own or shared read" on public.notes for select to authenticated using (author_id = (select auth.uid()) or public.in_room(room_id));
create policy "own insert" on public.notes for insert to authenticated with check (author_id = (select auth.uid()) and (room_id is null or public.in_room(room_id)));
create policy "own update" on public.notes for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()) and (room_id is null or public.in_room(room_id)));
drop policy "members read" on public.decks;
drop policy "own insert" on public.decks;
drop policy "own update" on public.decks;
create policy "own or shared read" on public.decks for select to authenticated using (owner_id = (select auth.uid()) or public.in_room(room_id));
create policy "own insert" on public.decks for insert to authenticated with check (owner_id = (select auth.uid()) and (room_id is null or public.in_room(room_id)));
create policy "own update" on public.decks for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and (room_id is null or public.in_room(room_id)));
drop policy "members read" on public.quizzes;
drop policy "own insert" on public.quizzes;
drop policy "own update" on public.quizzes;
create policy "own or shared read" on public.quizzes for select to authenticated using (owner_id = (select auth.uid()) or public.in_room(room_id));
create policy "own insert" on public.quizzes for insert to authenticated with check (owner_id = (select auth.uid()) and (room_id is null or public.in_room(room_id)));
create policy "own update" on public.quizzes for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and (room_id is null or public.in_room(room_id)));
drop policy "members read" on public.cards;
create policy "read with the deck" on public.cards for select to authenticated using (exists (select 1 from public.decks d where d.id = deck_id));
drop policy "members read" on public.questions;
create policy "read with the quiz" on public.questions for select to authenticated using (exists (select 1 from public.quizzes q where q.id = quiz_id));
drop policy "members read" on public.quiz_attempts;
drop policy "own insert" on public.quiz_attempts;
create policy "read with the quiz" on public.quiz_attempts for select to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.quizzes q where q.id = quiz_id));
create policy "own insert" on public.quiz_attempts for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.quizzes q where q.id = quiz_id));
drop policy "own reviews" on public.card_reviews;
create policy "own reviews" on public.card_reviews for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- study sessions: yours, and people who share a room with you
drop policy "Members see sessions" on public.study_sessions;
drop policy "Members log own sessions" on public.study_sessions;
create policy "see sessions of people in your rooms" on public.study_sessions for select to authenticated using (public.shares_room(user_id));
create policy "log own sessions" on public.study_sessions for insert to authenticated with check ((select auth.uid()) = user_id);

-- subjects belong to a room
drop policy "members add subjects" on public.subjects;
drop policy "members read subjects" on public.subjects;
drop policy "creator or admin deletes subject" on public.subjects;
drop policy "creator or admin updates subject" on public.subjects;
create policy "room members read subjects" on public.subjects for select to authenticated using (public.in_room(room_id));
create policy "room members add subjects" on public.subjects for insert to authenticated with check (created_by = (select auth.uid()) and public.in_room(room_id));
create policy "creator or room admin updates subject" on public.subjects for update to authenticated using (created_by = (select auth.uid()) or public.is_room_admin(room_id)) with check (public.in_room(room_id));
create policy "creator or room admin deletes subject" on public.subjects for delete to authenticated using (created_by = (select auth.uid()) or public.is_room_admin(room_id));
drop policy "own profile_subjects insert" on public.profile_subjects;
drop policy "members read profile_subjects" on public.profile_subjects;
create policy "own profile_subjects insert" on public.profile_subjects for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.subjects s where s.id = subject_id));
create policy "read profile_subjects" on public.profile_subjects for select to authenticated using (public.shares_room(user_id));

-- quotes: anyone in the room adds; you edit your own; room admins remove any
drop policy "admin adds quotes" on public.daily_quotes;
drop policy "admin deletes quotes" on public.daily_quotes;
drop policy "admin edits quotes" on public.daily_quotes;
drop policy "members see quotes" on public.daily_quotes;
create policy "room members see quotes" on public.daily_quotes for select to authenticated using (public.in_room(room_id));
create policy "room members add quotes" on public.daily_quotes for insert to authenticated with check (created_by = (select auth.uid()) and public.in_room(room_id));
create policy "own quote edits" on public.daily_quotes for update to authenticated using (created_by = (select auth.uid()) or public.is_room_admin(room_id)) with check (public.in_room(room_id));
create policy "own or room admin deletes quotes" on public.daily_quotes for delete to authenticated using (created_by = (select auth.uid()) or public.is_room_admin(room_id));

-- room theme
drop policy "admin edits theme media" on public.theme_media;
drop policy "members see theme media" on public.theme_media;
drop policy "admin adds theme media" on public.theme_media;
drop policy "admin deletes theme media" on public.theme_media;
create policy "room members see theme media" on public.theme_media for select to authenticated using (public.in_room(room_id));
create policy "room admin adds theme media" on public.theme_media for insert to authenticated with check (public.is_room_admin(room_id));
create policy "room admin edits theme media" on public.theme_media for update to authenticated using (public.is_room_admin(room_id)) with check (public.is_room_admin(room_id));
create policy "room admin deletes theme media" on public.theme_media for delete to authenticated using (public.is_room_admin(room_id));
drop policy "members see site theme" on public.site_theme;
drop policy "admin edits site theme" on public.site_theme;
create policy "room members see room theme" on public.site_theme for select to authenticated using (public.in_room(room_id));
create policy "room admin edits room theme" on public.site_theme for update to authenticated using (public.is_room_admin(room_id)) with check (public.is_room_admin(room_id));

-- storage: theme files live under <room id>/..., note files are readable by whoever can read the note
create or replace function public.path_room(p text) returns uuid
language sql immutable set search_path to '' as $$
  select case when split_part(p, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p, '/', 1)::uuid end;
$$;
drop policy "admin deletes theme files" on storage.objects;
drop policy "admin lists theme files" on storage.objects;
drop policy "admin uploads theme files" on storage.objects;
drop policy "admin updates theme files" on storage.objects;
create policy "room admin deletes theme files" on storage.objects for delete to authenticated using (bucket_id = 'theme' and public.is_room_admin(public.path_room(name)));
create policy "room admin lists theme files" on storage.objects for select to authenticated using (bucket_id = 'theme' and public.is_room_admin(public.path_room(name)));
create policy "room admin uploads theme files" on storage.objects for insert to authenticated with check (bucket_id = 'theme' and public.is_room_admin(public.path_room(name)));
create policy "room admin updates theme files" on storage.objects for update to authenticated using (bucket_id = 'theme' and public.is_room_admin(public.path_room(name)));
drop policy "members read note files" on storage.objects;
create policy "readers of the note read its file" on storage.objects for select to authenticated using (bucket_id = 'notes' and exists (select 1 from public.notes n where n.file_path = name));

-- ---------------------------------------------------------------- room rpcs
create or replace function public.room_join_row(r uuid, role text default 'member') returns void
language plpgsql security definer set search_path to '' as $$
begin
  if (select count(*) from public.room_members where room_id = r) >= 30 then
    raise exception 'This room is full (30 people max).';
  end if;
  insert into public.room_members (room_id, user_id, role) values (r, auth.uid(), role) on conflict do nothing;
  update public.profiles set current_room = r where id = auth.uid();
end $$;
revoke execute on function public.room_join_row(uuid, text) from public, anon, authenticated;

create or replace function public.create_room(room_name text, mode text default 'invite', pass text default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare rid uuid; nn text := regexp_replace(btrim(room_name), '\s+', ' ', 'g');
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if char_length(nn) not between 1 and 40 then raise exception 'Room names are 1 to 40 characters.'; end if;
  if mode not in ('invite', 'password', 'open') then raise exception 'Unknown join mode.'; end if;
  if mode = 'password' and char_length(coalesce(pass, '')) < 4 then raise exception 'Passwords need at least 4 characters.'; end if;
  if (select count(*) from public.rooms where owner_id = auth.uid()) >= 5 then
    raise exception 'You can own up to 5 rooms. Delete one or hand it to a friend first.';
  end if;
  insert into public.rooms (name, owner_id, join_mode, password_hash)
    values (nn, auth.uid(), mode, case when mode = 'password' then extensions.crypt(pass, extensions.gen_salt('bf')) end)
    returning id into rid;
  insert into public.site_theme (room_id) values (rid);
  perform public.room_join_row(rid, 'owner');
  return rid;
end $$;

-- join with an invite code, or a listed room by id (open, or with its password)
create or replace function public.join_room(code text default null, room uuid default null, pass text default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare r public.rooms;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if nullif(btrim(code), '') is not null then
    select * into r from public.rooms where invite_code = upper(btrim(code));
    if r.id is null then raise exception 'That invite code doesn''t match any room. Ask for the latest link.'; end if;
  else
    select * into r from public.rooms where id = room;
    if r.id is null then raise exception 'That room doesn''t exist anymore.'; end if;
    if exists (select 1 from public.room_members where room_id = r.id and user_id = auth.uid()) then
      update public.profiles set current_room = r.id where id = auth.uid();
      return r.id;
    end if;
    if r.join_mode = 'invite' then raise exception 'This room is invite only. Ask someone inside for the link.'; end if;
    if r.join_mode = 'password' then
      if (select count(*) from public.room_join_attempts where user_id = auth.uid() and at > now() - interval '10 minutes') >= 5 then
        raise exception 'Too many wrong tries. Wait a few minutes and try again.';
      end if;
      if r.password_hash is null or extensions.crypt(coalesce(pass, ''), r.password_hash) <> r.password_hash then
        insert into public.room_join_attempts (user_id, room_id) values (auth.uid(), r.id);
        return null; -- wrong password
      end if;
    end if;
  end if;
  perform public.room_join_row(r.id);
  return r.id;
end $$;

-- rooms anyone can find: open or password ones
create or replace function public.find_rooms(q text default '')
returns table (id uuid, name text, description text, join_mode text, members bigint, owner_name text, joined boolean)
language sql stable security definer set search_path to '' as $$
  select r.id, r.name, r.description, r.join_mode,
         (select count(*) from public.room_members m where m.room_id = r.id),
         (select p.display_name from public.profiles p where p.id = r.owner_id),
         exists (select 1 from public.room_members m where m.room_id = r.id and m.user_id = auth.uid())
  from public.rooms r
  where r.join_mode in ('open', 'password') and auth.uid() is not null
    and (coalesce(btrim(q), '') = '' or r.name ilike '%' || btrim(q) || '%')
  order by 5 desc, r.created_at desc
  limit 40;
$$;

-- name of the room an invite link points to, so the join screen can say where you're going
create or replace function public.room_by_code(code text)
returns table (id uuid, name text, members bigint)
language sql stable security definer set search_path to '' as $$
  select r.id, r.name, (select count(*) from public.room_members m where m.room_id = r.id)
  from public.rooms r where r.invite_code = upper(btrim(code)) and auth.uid() is not null;
$$;

create or replace function public.room_invite_code(room uuid) returns text
language sql stable security definer set search_path to '' as $$
  select invite_code from public.rooms where id = room and public.is_room_admin(room);
$$;

create or replace function public.new_room_code(room uuid) returns text
language plpgsql security definer set search_path to '' as $$
declare c text := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
begin
  if not public.is_room_admin(room) then raise exception 'Only the room owner or an admin can do this.'; end if;
  update public.rooms set invite_code = c where id = room;
  return c;
end $$;

create or replace function public.update_room(room uuid, room_name text, room_description text, mode text, pass text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare nn text := regexp_replace(btrim(room_name), '\s+', ' ', 'g'); r public.rooms;
begin
  if not public.is_room_admin(room) then raise exception 'Only the room owner or an admin can change the room.'; end if;
  select * into r from public.rooms where id = room;
  if char_length(nn) not between 1 and 40 then raise exception 'Room names are 1 to 40 characters.'; end if;
  if mode not in ('invite', 'password', 'open') then raise exception 'Unknown join mode.'; end if;
  if nullif(pass, '') is not null and char_length(pass) < 4 then raise exception 'Passwords need at least 4 characters.'; end if;
  if mode = 'password' and r.password_hash is null and nullif(pass, '') is null then raise exception 'Pick a password for the room.'; end if;
  update public.rooms set
    name = nn,
    description = nullif(left(btrim(coalesce(room_description, '')), 160), ''),
    join_mode = mode,
    password_hash = case when nullif(pass, '') is not null then extensions.crypt(pass, extensions.gen_salt('bf')) else password_hash end
  where id = room;
end $$;

create or replace function public.leave_room(room uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if public.room_role(room) = 'owner' then
    if exists (select 1 from public.room_members where room_id = room and user_id <> auth.uid()) then
      raise exception 'You own this room. Hand it to someone else first, or delete the room.';
    end if;
    delete from public.rooms where id = room;
    return;
  end if;
  delete from public.room_members where room_id = room and user_id = auth.uid();
end $$;

create or replace function public.remove_member(room uuid, member uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare mine text := public.room_role(room); theirs text;
begin
  select role into theirs from public.room_members where room_id = room and user_id = member;
  if theirs is null then return; end if;
  if member = auth.uid() then raise exception 'Use Leave room instead.'; end if;
  if mine is null or mine = 'member' or theirs = 'owner' or (theirs = 'admin' and mine <> 'owner') then
    raise exception 'You can''t remove this person.';
  end if;
  delete from public.room_members where room_id = room and user_id = member;
end $$;

create or replace function public.set_member_role(room uuid, member uuid, new_role text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if public.room_role(room) <> 'owner' or public.room_role(room) is null then raise exception 'Only the room owner can change roles.'; end if;
  if new_role not in ('admin', 'member') then raise exception 'Unknown role.'; end if;
  if member = auth.uid() then raise exception 'You''re the owner. Hand the room over instead.'; end if;
  update public.room_members set role = new_role where room_id = room and user_id = member;
end $$;

create or replace function public.transfer_room(room uuid, member uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if coalesce(public.room_role(room), '') <> 'owner' then raise exception 'Only the room owner can hand it over.'; end if;
  if not exists (select 1 from public.room_members where room_id = room and user_id = member) or member = auth.uid() then
    raise exception 'Pick someone in the room.';
  end if;
  update public.room_members set role = 'owner' where room_id = room and user_id = member;
  update public.room_members set role = 'admin' where room_id = room and user_id = auth.uid();
  update public.rooms set owner_id = member where id = room;
end $$;

create or replace function public.delete_room(room uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if coalesce(public.room_role(room), '') <> 'owner' then raise exception 'Only the room owner can delete it.'; end if;
  delete from public.rooms where id = room;
end $$;

-- the leaderboard of one room
drop function public.leaderboard(timestamptz);
create or replace function public.leaderboard(since timestamptz, room uuid)
returns table (user_id uuid, display_name text, avatar_url text, avatar_emoji text, accent text, minutes bigint, sessions bigint)
language sql stable security definer set search_path to '' as $$
  select p.id, p.display_name, p.avatar_url, p.avatar_emoji, p.accent, coalesce(sum(s.minutes), 0), count(s.id)
  from public.room_members m
  join public.profiles p on p.id = m.user_id
  left join public.study_sessions s on s.user_id = p.id and s.ended_at >= since
  where m.room_id = room and public.in_room(room)
  group by p.id
  order by 6 desc, p.display_name;
$$;

-- the previous site build calls leaderboard(since): answer for your current room
create or replace function public.leaderboard(since timestamptz)
returns table (user_id uuid, display_name text, avatar_url text, avatar_emoji text, accent text, minutes bigint, sessions bigint)
language sql stable security invoker set search_path to '' as $$
  select * from public.leaderboard(since, public.default_room());
$$;

-- subjects: rename/merge inside one room
create or replace function public.rename_subject(sid bigint, new_name text) returns void
language plpgsql security definer set search_path to '' as $$
declare old text; rid uuid; nn text := regexp_replace(btrim(new_name), '\s+', ' ', 'g');
begin
  select name, room_id into old, rid from public.subjects where id = sid and (created_by = auth.uid() or public.is_room_admin(room_id));
  if old is null then raise exception 'Only the person who added this subject, or a room admin, can rename it.'; end if;
  if char_length(nn) not between 1 and 40 then raise exception 'Subject names are 1 to 40 characters.'; end if;
  if exists (select 1 from public.subjects where room_id = rid and lower(btrim(name)) = lower(nn) and id <> sid) then
    raise exception 'That subject already exists. Merge them instead.';
  end if;
  update public.subjects set name = nn where id = sid;
  update public.notes set subject = nn where room_id = rid and lower(btrim(subject)) = lower(btrim(old));
  update public.decks set subject = nn where room_id = rid and lower(btrim(subject)) = lower(btrim(old));
  update public.quizzes set subject = nn where room_id = rid and lower(btrim(subject)) = lower(btrim(old));
  update public.events set subject = nn where room_id = rid and lower(btrim(subject)) = lower(btrim(old));
end $$;

create or replace function public.merge_subject(from_id bigint, into_id bigint) returns void
language plpgsql security definer set search_path to '' as $$
declare a text; b text; rid uuid;
begin
  if from_id = into_id then return; end if;
  select name, room_id into a, rid from public.subjects where id = from_id;
  select name into b from public.subjects where id = into_id and room_id = rid;
  if a is null or b is null then raise exception 'Subject not found.'; end if;
  if not public.is_room_admin(rid) then raise exception 'Only a room admin can merge subjects.'; end if;
  update public.notes set subject = b where room_id = rid and lower(btrim(subject)) = lower(btrim(a));
  update public.decks set subject = b where room_id = rid and lower(btrim(subject)) = lower(btrim(a));
  update public.quizzes set subject = b where room_id = rid and lower(btrim(subject)) = lower(btrim(a));
  update public.events set subject = b where room_id = rid and lower(btrim(subject)) = lower(btrim(a));
  insert into public.profile_subjects (user_id, subject_id)
    select user_id, into_id from public.profile_subjects where subject_id = from_id on conflict do nothing;
  delete from public.subjects where id = from_id;
end $$;

-- the previous site build still calls these
create or replace function public.join_squad(code text) returns boolean
language plpgsql security definer set search_path to '' as $$
declare r uuid;
begin
  if auth.uid() is null then return false; end if;
  select id into r from public.rooms where invite_code = upper(btrim(code));
  if r is null then return false; end if;
  perform public.room_join_row(r);
  return true;
end $$;
create or replace function public.new_invite_code() returns text
language plpgsql security definer set search_path to '' as $$
declare r uuid := public.default_room();
begin
  return public.new_room_code(r);
end $$;

-- new accounts aren't in any room until they create or join one
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url, member, is_admin)
  values (new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), 40),
    new.raw_user_meta_data->>'avatar_url', false, false);
  return new;
end $$;

create or replace function public.touch_last_seen() returns timestamptz
language sql security definer set search_path to '' as $$
  update public.profiles set last_seen = now()
   where id = (select auth.uid()) and (last_seen is null or last_seen < now() - interval '45 seconds')
  returning last_seen;
$$;

-- the old squad table and shared timer are no longer used
drop function if exists public.room_advance(timestamptz);
drop function if exists public.server_now();
alter publication supabase_realtime drop table public.room;
drop table public.room;

alter publication supabase_realtime add table public.room_members;

revoke execute on function public.create_room(text, text, text), public.join_room(text, uuid, text), public.find_rooms(text), public.room_by_code(text),
  public.room_invite_code(uuid), public.new_room_code(uuid), public.update_room(uuid, text, text, text, text), public.leave_room(uuid),
  public.remove_member(uuid, uuid), public.set_member_role(uuid, uuid, text), public.transfer_room(uuid, uuid), public.delete_room(uuid),
  public.leaderboard(timestamptz, uuid) from public, anon;
grant execute on function public.create_room(text, text, text), public.join_room(text, uuid, text), public.find_rooms(text), public.room_by_code(text),
  public.room_invite_code(uuid), public.new_room_code(uuid), public.update_room(uuid, text, text, text, text), public.leave_room(uuid),
  public.remove_member(uuid, uuid), public.set_member_role(uuid, uuid, text), public.transfer_room(uuid, uuid), public.delete_room(uuid),
  public.leaderboard(timestamptz, uuid) to authenticated;
