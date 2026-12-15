;
do $t$
declare
  a uuid := (select id from public.profiles where is_admin limit 1);
  b uuid := (select id from public.profiles where not is_admin order by created_at limit 1);
  c uuid := gen_random_uuid();
  first uuid; r2 uuid; res jsonb := '{}'; n int; x text; ok boolean;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values (c, 'stranger@example.com', '{"full_name":"Stranger Test"}', 'authenticated', 'authenticated');
  select id into first from public.rooms;
  res := res || jsonb_build_object('first_room', (select row_to_json(r)::jsonb - 'password_hash' from public.rooms r), 'members', (select json_agg(role) from public.room_members), 'stranger_member', (select member from public.profiles where id = c));

  -- stranger
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := res || jsonb_build_object('c_sees_msgs', (select count(*) from public.messages), 'c_sees_notes', (select count(*) from public.notes),
     'c_sees_profiles', (select count(*) from public.profiles), 'c_sees_rooms', (select count(*) from public.rooms), 'c_find', (select count(*) from public.find_rooms('')),
     'c_by_code', (select name from public.room_by_code('c91e49')));
  begin
    insert into public.messages (user_id, body) values (c, 'hack');
    res := res || '{"c_insert_msg":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('c_insert_msg', sqlerrm); end;
  r2 := public.create_room('Test Room', 'password', 'secret1');
  insert into public.messages (user_id, body) values (c, 'hello mine');
  insert into public.notes (author_id, title, body) values (c, 'private', 'x') ;
  update public.notes set room_id = null where author_id = c;
  insert into public.subjects (name, created_by) values ('History', c);
  res := res || jsonb_build_object('c_msgs_now', (select count(*) from public.messages), 'c_msg_room_ok', (select room_id = r2 from public.messages where user_id = c),
    'c_theme_rows', (select count(*) from public.site_theme), 'c_lb', (select count(*) from public.leaderboard(now() - interval '7 days', r2)),
    'c_lb_first', (select count(*) from public.leaderboard(now() - interval '7 days', first)), 'c_old_lb', (select count(*) from public.leaderboard(now() - interval '7 days')),
    'c_code', public.room_invite_code(r2) is not null, 'c_first_code', public.room_invite_code(first));
  reset role;

  -- member b of first room
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := res || jsonb_build_object('b_sees_msgs', (select count(*) from public.messages), 'b_sees_c_note', (select count(*) from public.notes where author_id = c),
     'b_profiles', (select count(*) from public.profiles), 'b_find', (select json_agg(f) from public.find_rooms('test') f));
  res := res || jsonb_build_object('b_wrong_pw', public.join_room(null, r2, 'nope'));
  res := res || jsonb_build_object('b_right_pw', public.join_room(null, r2, 'secret1') = r2);
  res := res || jsonb_build_object('b_sees_c_profile', (select count(*) from public.profiles where id = c),
     'b_sees_c_msg', (select count(*) from public.messages where user_id = c), 'b_sees_c_private', (select count(*) from public.notes where author_id = c));
  begin perform public.remove_member(r2, c); res := res || '{"b_remove_owner":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('b_remove_owner', sqlerrm); end;
  begin perform public.new_room_code(first); res := res || '{"b_new_code":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('b_new_code', sqlerrm); end;
  begin update public.room_members set role = 'owner' where user_id = b; res := res || jsonb_build_object('b_role_hack', (select role from public.room_members where user_id = b and room_id = r2));
  exception when others then res := res || jsonb_build_object('b_role_hack', sqlerrm); end;
  begin perform password_hash from public.rooms; res := res || '{"b_read_hash":"ALLOWED"}';
  exception when others then res := res || jsonb_build_object('b_read_hash', sqlerrm); end;
  perform public.leave_room(r2);
  res := res || jsonb_build_object('b_after_leave_msgs_c', (select count(*) from public.messages where user_id = c), 'b_member_flag', (select member from public.profiles where id = b));
  reset role;

  -- owner c manages room
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.update_room(r2, 'Renamed', 'desc', 'open', null);
  begin perform public.leave_room(r2); res := res || jsonb_build_object('c_leave_alone', (select count(*) from public.rooms where id = r2));
  exception when others then res := res || jsonb_build_object('c_leave_alone', sqlerrm); end;
  res := res || jsonb_build_object('c_member_flag_after', (select member from public.profiles where id = c));
  reset role;

  -- old client compat for a: join_squad + new_invite_code
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.events (owner_id, title, kind, starts_at) values (a, 't', 'other', now()) returning room_id = first into ok;
  res := res || jsonb_build_object('a_new_code', public.new_invite_code() is not null, 'a_msgs', (select count(*) from public.messages), 'a_insert_default', ok);
  reset role;
  raise notice 'TEST RESULT %', jsonb_pretty(res);
end $t$;
