-- Run with psql on a disposable local database. All fixtures roll back.
begin;
do $$
declare
  handle text := 'case-' || gen_random_uuid();
  ip inet := '192.0.2.50';
  reservation uuid;
  i int;
begin
  insert into auth.users(id, raw_user_meta_data) values (gen_random_uuid(), jsonb_build_object('login','ПандаSQL'));
  begin
    insert into auth.users(id, raw_user_meta_data) values (gen_random_uuid(), jsonb_build_object('login','пандаsql'));
    raise exception 'duplicate login accepted';
  exception when unique_violation then
    null;
  end;
  if planner_private.login_key(' ЁлКаABC ') <> 'ёлкаabc' then raise exception 'case folding'; end if;
  for i in 1..5 loop
    if public.account_reserve_login(handle, ip) is null then raise exception 'early account block'; end if;
  end loop;
  if public.account_reserve_login(upper(handle), '192.0.2.51') is not null then raise exception 'case or IP changed account limit'; end if;
  update planner_private.login_attempts set attempted_at = clock_timestamp() - interval '16 minutes'
    where account_key = 'pages:' || planner_private.login_key(handle);
  reservation := public.account_reserve_login(handle, ip);
  if reservation is null then raise exception 'window did not reopen'; end if;
  perform public.account_release_login(reservation);
  for i in 1..25 loop
    if public.account_reserve_login(handle || i, ip) is null then raise exception 'early IP block'; end if;
  end loop;
  if public.account_reserve_login(handle || 'other', ip) is not null then raise exception 'IP limit missing'; end if;
  if public.account_reserve_login(handle || 'other', '192.0.2.51') is null then raise exception 'another IP blocked'; end if;
  -- Registration has its own IP quota. Login failures from the same address
  -- must not use it up, and signups must not use up the password quota.
  for i in 1..25 loop
    if not public.account_reserve_registration(ip) then raise exception 'shared IP limits'; end if;
    if not public.account_reserve_registration('192.0.2.52') then raise exception 'early signup limit'; end if;
  end loop;
  if public.account_reserve_registration(ip) then raise exception 'registration IP limit missing'; end if;
  if public.account_reserve_login(handle || 'signup', '192.0.2.52') is null then raise exception 'registration blocked a login'; end if;
  if not public.account_reserve_registration('192.0.2.53') then raise exception 'unrelated IP blocked'; end if;
  if has_function_privilege('anon','public.account_reserve_registration(inet)','EXECUTE') or
     has_function_privilege('authenticated','public.account_reserve_registration(inet)','EXECUTE') or
     not has_function_privilege('service_role','public.account_reserve_registration(inet)','EXECUTE') or
     has_table_privilege('authenticated','planner_private.login_attempts','SELECT,INSERT,UPDATE,DELETE') or
     has_table_privilege('anon','planner_private.login_attempts','SELECT,INSERT,UPDATE,DELETE') or
     has_function_privilege('anon','public.account_login_email(text)','EXECUTE') or
     has_function_privilege('authenticated','public.account_reserve_login(text,inet)','EXECUTE') or
     has_function_privilege('authenticated','public.account_password_hook(jsonb)','EXECUTE') then raise exception 'public RPC'; end if;
end
$$;
rollback;
