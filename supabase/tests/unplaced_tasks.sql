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
  insert into public.unplaced_tasks values (owner_id, 1, '[]');
  if (select count(*) from public.unplaced_tasks) <> 1 then
    raise exception 'can see another account';
  end if;
  update public.unplaced_tasks set revision=2, payload='[{"id":"one"}]'
    where account_id=owner_id and revision=1;
  if not found then raise exception 'own tray write rejected'; end if;
  update public.unplaced_tasks set payload='[]' where account_id=owner_id and revision=1;
  if found then raise exception 'stale write accepted'; end if;
  update public.unplaced_tasks set revision=2 where account_id=other_id;
  if found then raise exception 'can write to another account'; end if;
  reset role;
  if (select revision from public.unplaced_tasks where account_id=other_id) <> 1 then
    raise exception 'changed another account';
  end if;
end $$;
rollback;
