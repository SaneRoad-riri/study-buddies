-- Room look: each room gets its own color and either a photo or a logo icon.
-- The photo lives in the public "theme" bucket at <room id>/logo/<uuid>.webp (admins can already
-- write there). Only the owner and admins change it, through update_room_look.

alter table public.rooms
  add column color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  add column icon text check (icon ~ '^[a-zA-Z]{1,20}$'),
  add column photo_path text check (photo_path ~ '^[0-9a-f-]{36}/logo/[0-9a-zA-Z-]{1,60}\.webp$');

grant select (color, icon, photo_path) on public.rooms to authenticated;

create or replace function public.update_room_look(room uuid, room_name text, room_color text, room_icon text, room_photo text)
returns void language plpgsql security definer set search_path to '' as $$
declare nn text := regexp_replace(btrim(coalesce(room_name, '')), '\s+', ' ', 'g');
begin
  if not public.is_room_admin(room) then raise exception 'Only the room owner or an admin can change the room.'; end if;
  if char_length(nn) not between 1 and 40 then raise exception 'Room names are 1 to 40 characters.'; end if;
  if nullif(room_color, '') is not null and room_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Pick a color from the list.'; end if;
  if nullif(room_icon, '') is not null and room_icon !~ '^[a-zA-Z]{1,20}$' then raise exception 'Pick a logo from the list.'; end if;
  if nullif(room_photo, '') is not null and split_part(room_photo, '/', 1) <> room::text then raise exception 'That photo belongs to another room.'; end if;
  update public.rooms set
    name = nn,
    color = nullif(room_color, ''),
    icon = nullif(room_icon, ''),
    photo_path = nullif(room_photo, '')
  where id = room;
end $$;

-- Find rooms and the invite screen show the room's look too (return types change, so drop first)
drop function public.find_rooms(text);
create function public.find_rooms(q text default '')
returns table (id uuid, name text, description text, join_mode text, members bigint, owner_name text, joined boolean, color text, icon text, photo_path text)
language sql stable security definer set search_path to '' as $$
  select r.id, r.name, r.description, r.join_mode,
         (select count(*) from public.room_members m where m.room_id = r.id),
         (select p.display_name from public.profiles p where p.id = r.owner_id),
         exists (select 1 from public.room_members m where m.room_id = r.id and m.user_id = auth.uid()),
         r.color, r.icon, r.photo_path
  from public.rooms r
  where r.join_mode in ('open', 'password') and auth.uid() is not null
    and (coalesce(btrim(q), '') = '' or r.name ilike '%' || btrim(q) || '%')
  order by 5 desc, r.created_at desc
  limit 40;
$$;

drop function public.room_by_code(text);
create function public.room_by_code(code text)
returns table (id uuid, name text, members bigint, color text, icon text, photo_path text)
language sql stable security definer set search_path to '' as $$
  select r.id, r.name, (select count(*) from public.room_members m where m.room_id = r.id), r.color, r.icon, r.photo_path
  from public.rooms r where r.invite_code = upper(btrim(code)) and auth.uid() is not null;
$$;

revoke execute on function public.update_room_look(uuid, text, text, text, text), public.find_rooms(text), public.room_by_code(text) from public, anon;
grant execute on function public.update_room_look(uuid, text, text, text, text), public.find_rooms(text), public.room_by_code(text) to authenticated;
