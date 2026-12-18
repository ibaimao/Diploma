-- Run after all account migrations in a disposable local Supabase database.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
begin
  insert into auth.users(id,raw_user_meta_data)
    select id, jsonb_build_object('login',left(id::text,24))
    from unnest(array[owner_id,other_id]) as id;
  if has_table_privilege('anon','public.unplaced_tasks','SELECT') or
     has_table_privilege('anon','public.unplaced_tasks','INSERT') then
    raise exception 'anonymous tray access';
  end if;
  insert into public.unplaced_tasks values (other_id, 1, '[]');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id)::text,true);
  set local role authenticated;
  if has_table_privilege('authenticated','public.unplaced_tasks','INSERT')
    or has_column_privilege('authenticated','public.unplaced_tasks','payload','UPDATE')
    or has_function_privilege('authenticated','public.plan_read(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.plan_history(uuid,bigint)','EXECUTE')
    or has_function_privilege('authenticated','public.plan_commit(uuid,bigint,text,jsonb,jsonb,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.plan_import_sqlite(uuid,uuid,text,bigint,jsonb,jsonb)','EXECUTE')
    then raise exception 'Direct access to server-only plan operations'; end if;
  if (select count(*) from public.unplaced_tasks) <> 0 then raise exception 'Can see another account'; end if;
  reset role;
  if (select revision from public.unplaced_tasks where account_id=other_id) <> 1 then
    raise exception 'changed another account';
  end if;
end $$;
rollback;
