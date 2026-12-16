-- Run after rooms_stub_base.sql, 20261215_rooms.sql and 20261216_room_look.sql (each with psql -1).
do $t$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a'; -- owner
  b uuid := '00000000-0000-0000-0000-00000000000b'; -- member
  r uuid := (select id from public.rooms limit 1);
  res jsonb := '{}';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.update_room_look(r, '  Riri''s   Study Room ', '#e8608a', 'books', r || '/logo/0b1c2d3e-aaaa-bbbb-cccc-123456789abc.webp');
  res := res || jsonb_build_object('owner_saved', (select row_to_json(x)::jsonb from (select name, color, icon, photo_path is not null as has_photo from public.rooms where id = r) x));
  begin perform public.update_room_look(r, 'X', 'red', null, null); res := res || '{"bad_color":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('bad_color', sqlerrm); end;
  begin perform public.update_room_look(r, 'X', null, null, gen_random_uuid() || '/logo/abc.webp'); res := res || '{"other_room_photo":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('other_room_photo', sqlerrm); end;
  begin perform public.update_room_look(r, 'X', null, null, r || '/../evil.png'); res := res || '{"bad_path":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('bad_path', left(sqlerrm, 60)); end;
  res := res || jsonb_build_object('find', (select row_to_json(f)::jsonb ->> 'color' from public.find_rooms('') f limit 1));
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := res || jsonb_build_object('member_reads', (select color || ' ' || icon from public.rooms where id = r));
  begin perform public.update_room_look(r, 'Hacked', null, null, null); res := res || '{"member_edit":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('member_edit', sqlerrm); end;
  begin update public.rooms set color = '#000000' where id = r; res := res || '{"member_direct_update":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('member_direct_update', sqlerrm); end;
  reset role;
  raise notice 'TEST RESULT %', jsonb_pretty(res);
end $t$;
