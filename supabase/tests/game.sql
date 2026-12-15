-- Disposable local Supabase test, including stale writes and failed debits.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  w jsonb;
  change_set jsonb;
begin
  if has_function_privilege('authenticated','public.game_read(uuid,text)','EXECUTE') or
     has_function_privilege('anon','public.game_commit(uuid,jsonb)','EXECUTE') or
     has_function_privilege('authenticated','public.game_commit(uuid,jsonb)','EXECUTE') or
     has_function_privilege('anon','public.game_read(uuid,text)','EXECUTE') then
    raise exception 'game RPC accessible outside the service';
  end if;
  insert into auth.users(id,raw_user_meta_data)
    select id, jsonb_build_object('login',left(id::text,24)) from unnest(array[owner_id,other_id]) as id;
  w := public.game_read(owner_id,'test-task')->'wallet';
  if (w->>'balance')::int <> 20 or
     (select count(*) from planner_private.game_operations where account_id=owner_id and operation_key='welcome' and amount=20) <> 1 or
     (select tutorial from public.profiles where id=owner_id) <> 'welcome' then
    raise exception 'missing registration credit or tutorial';
  end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id)::text,true);
  set local role authenticated;
  update public.profiles set tutorial='week-next' where id=owner_id;
  if not found then raise exception 'cannot save own progress'; end if;
  update public.profiles set tutorial='done' where id=other_id;
  if found then raise exception 'can edit another tutorial'; end if;
  reset role;
  if (select tutorial from public.profiles where id=owner_id) <> 'week-next' or
     (select tutorial from public.profiles where id=other_id) <> 'welcome' or
     public.game_read(owner_id,null)->'wallet' <> w then
    raise exception 'tutorial status changed the wrong account or its balance';
  end if;
  change_set := jsonb_build_object('wallet',w||'{"balance":30}'::jsonb,
    'operations','[{"key":"reward:day:2026-12-10:day-task","amount":10}]'::jsonb,'task','test-task');
  if not public.game_commit(owner_id,change_set) then raise exception 'first credit rejected'; end if;
  if public.game_commit(owner_id,change_set) then raise exception 'stale version committed'; end if;
  if not (public.game_read(owner_id,'test-task')->>'counted')::boolean or
     (public.game_read(other_id,'test-task')->>'counted')::boolean then
    raise exception 'creation deduplication is not account-scoped';
  end if;
  w := public.game_read(owner_id,null)->'wallet';
  begin
    perform public.game_commit(owner_id,jsonb_build_object('wallet',w||'{"balance":-10}'::jsonb,
      'operations','[{"key":"purchase:heart","amount":-40}]'::jsonb));
    raise exception 'negative balance accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.game_commit(owner_id,jsonb_build_object('wallet',w||'{"balance":40}'::jsonb,
      'operations',change_set->'operations'));
    raise exception 'duplicate reward accepted';
  exception when unique_violation then null;
  end;
  if public.game_read(owner_id,null)->'wallet' <> w or (public.game_read(other_id,null)#>>'{wallet,balance}')::int <> 20 then
    raise exception 'rollback or isolation failed';
  end if;
end
$$;
rollback;
