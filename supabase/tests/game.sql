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
  change_set := jsonb_build_object('wallet',w||'{"balance":10}'::jsonb,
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
      'operations','[{"key":"purchase:heart","amount":-20}]'::jsonb));
    raise exception 'negative balance accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.game_commit(owner_id,jsonb_build_object('wallet',w||'{"balance":20}'::jsonb,
      'operations',change_set->'operations'));
    raise exception 'duplicate reward accepted';
  exception when unique_violation then null;
  end;
  if public.game_read(owner_id,null)->'wallet' <> w or (public.game_read(other_id,null)#>>'{wallet,balance}')::int <> 0 then
    raise exception 'rollback or isolation failed';
  end if;
end
$$;
rollback;
