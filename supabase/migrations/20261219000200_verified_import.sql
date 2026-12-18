-- Only the operator's offline tool can call this function. Do not expose
-- a wallet import endpoint to a web client or trust uploaded SQLite files.
create table planner_private.sqlite_sources (
  source_id uuid primary key,
  account_id uuid not null references public.profiles(id),
  imported_at timestamptz not null default now()
);
alter table planner_private.sqlite_sources enable row level security;
revoke all on planner_private.sqlite_sources from public,anon,authenticated;

create function public.plan_import_sqlite(p_user uuid,p_source uuid,p_login text,
 p_revision bigint,p_state jsonb,p_bundle jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  wallet planner_private.game_wallets%rowtype;
  entry record;
  old jsonb;
  delta integer;
  first_copy boolean;
  used boolean;
  source jsonb := p_bundle->'wallet';
begin
  if not exists(select 1 from public.profiles where id=p_user and
    planner_private.login_key(login)=planner_private.login_key(p_login)) then
    raise exception 'Unverified account';
  end if;
  insert into planner_private.sqlite_sources(source_id,account_id) values(p_source,p_user)
    on conflict do nothing;
  first_copy:=found;
  if not exists(select 1 from planner_private.sqlite_sources where source_id=p_source and account_id=p_user)
    then raise exception 'Source already bound'; end if;

  if not public.plan_commit(p_user,p_revision,gen_random_uuid()::text,p_state,'[]','[]') then
    raise exception 'Plan changed, retry';
  end if;
  insert into planner_private.game_wallets(account_id) values(p_user) on conflict do nothing;
  select * into wallet from planner_private.game_wallets where account_id=p_user for update;
  used:=wallet.version>0 or wallet.inventory<>'[]'::jsonb;
  -- Stable operation keys de-duplicate the welcome credit, each quest and
  -- each purchase, even between independent copies of the same source.
  if (source->>'balance')::integer is distinct from
    (select coalesce(sum(amount),0) from jsonb_to_recordset(p_bundle->'operations') as op(amount integer))
    then raise exception 'Source ledger does not reconcile'; end if;
  with posted as (
    insert into planner_private.game_operations(account_id,operation_key,amount,created_at)
      select p_user,operation_key,amount,created_at
        from jsonb_to_recordset(p_bundle->'operations') as op(operation_key text,amount int,created_at timestamptz)
      on conflict do nothing returning amount
  ) select coalesce(sum(amount),0) into delta from posted;

  insert into planner_private.game_creations(account_id,task_id)
    select p_user,value from jsonb_array_elements_text(p_bundle->'creations') on conflict do nothing;
  insert into planner_private.pomodoro_log(account_id,run,sequence,task_id,phase,round,start_ms,end_ms,finished)
    select p_user,run,sequence,task_id,phase,round,start_ms,end_ms,finished
    from jsonb_to_recordset(p_bundle->'history') as h(run uuid,sequence bigint,task_id text,phase text,round int,start_ms bigint,end_ms bigint,finished boolean)
    on conflict do nothing;
  for entry in select * from jsonb_each(source->'progress') loop
    old:=wallet.progress->entry.key;
    wallet.progress:=jsonb_set(wallet.progress,array[entry.key],
      (select jsonb_object_agg(metric,greatest(coalesce((old->>metric)::bigint,0),coalesce((entry.value->>metric)::bigint,0)))
        from unnest(array['workMs','tasks','cycles','pomodoros','purchases']) metric)
      ||jsonb_build_object('earned',(select coalesce(jsonb_agg(distinct value),'[]'::jsonb)
        from jsonb_array_elements(coalesce(old->'earned','[]')||coalesce(entry.value->'earned','[]')))));
  end loop;
  update planner_private.game_wallets set
      version=version+1, balance=balance+delta,progress=wallet.progress,
      equipped=case when first_copy and not used then source->'equipped' else equipped end,
      inventory=(select coalesce(jsonb_agg(distinct value),'[]'::jsonb)
        from jsonb_array_elements(wallet.inventory||(source->'inventory')))
    where account_id=p_user;
  if first_copy then
    update public.profiles set display_name=p_bundle->>'name',avatar=p_bundle->>'avatar',
      planning_areas=array(select jsonb_array_elements_text(p_bundle->'areas'))
      where id=p_user and profile_version=0 and avatar is null;
  end if;
  return jsonb_build_object('firstCopy',first_copy,'change',delta,'balance',wallet.balance+delta);
end $$;
revoke all on function public.plan_import_sqlite(uuid,uuid,text,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.plan_import_sqlite(uuid,uuid,text,bigint,jsonb,jsonb) to service_role;
