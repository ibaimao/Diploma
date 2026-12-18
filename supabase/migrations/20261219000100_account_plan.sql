-- The old tray is kept as a read-only backup. Lock out legacy writers
-- before copying it. Task IDs, placement history and array order are intact.
lock table public.unplaced_tasks in share row exclusive mode;
revoke insert, update(revision,payload) on public.unplaced_tasks from authenticated;
alter table public.profiles add column profile_version bigint not null default 0;
create function planner_private.bump_profile() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.profile_version := old.profile_version + 1;
  return new;
end $$;
create trigger profile_version before update of display_name, avatar, planning_areas on public.profiles
  for each row execute function planner_private.bump_profile();

-- Tasks, events and settings form one versioned scheduling snapshot. This
-- prevents a placement racing with an edit to a recurring event.
create table planner_private.account_plans (
  account_id uuid primary key references public.profiles(id) on delete cascade,
  revision bigint not null check (revision >= 0),
  last_write text,
  state jsonb not null check (
    jsonb_typeof(state)='object' and
    state ?& array['tasks','events','removedTasks','removedEvents','lesson','timer','minutes'] and
    jsonb_typeof(state->'tasks')='array' and jsonb_typeof(state->'events')='array' and
    jsonb_typeof(state->'removedTasks')='array' and jsonb_typeof(state->'removedEvents')='array' and
    jsonb_typeof(state->'lesson')='object' and jsonb_typeof(state->'timer') in ('object','null') and
    jsonb_typeof(state->'minutes') in ('object','null'))
);
insert into planner_private.account_plans(account_id,revision,state)
select u.account_id,u.revision,jsonb_build_object(
 'tasks',u.payload::jsonb,'events','[]'::jsonb,'removedTasks','[]'::jsonb,'removedEvents','[]'::jsonb,
 'minutes',null,'timer',null,'lesson',jsonb_build_object('step',p.tutorial,'examples',null))
from public.unplaced_tasks u join public.profiles p on p.id=u.account_id;

create table planner_private.pomodoro_log (
  account_id uuid not null references public.profiles(id) on delete cascade,
  run uuid not null, sequence bigint not null check(sequence>0),
  task_id text, phase text not null check(phase in ('work','short','long')),
  round smallint not null check(round between 1 and 4),
  start_ms bigint not null, end_ms bigint not null check(end_ms>start_ms),
  finished boolean not null, primary key(account_id,run,sequence,start_ms)
);
create index pomodoro_history on planner_private.pomodoro_log(account_id,start_ms desc);
create index pomodoro_by_task on planner_private.pomodoro_log(account_id,task_id,start_ms);
alter table planner_private.account_plans enable row level security;
alter table planner_private.pomodoro_log enable row level security;
revoke all on planner_private.account_plans,planner_private.pomodoro_log from public,anon,authenticated;

create function public.plan_read(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('revision',coalesce(a.revision,0),'lastWrite',a.last_write,
 'state',a.state,'step',p.tutorial)
 from public.profiles p left join planner_private.account_plans a on p.id=a.account_id
 where p.id=p_user
$$;
create function public.plan_history(p_user uuid,p_before bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(to_jsonb(h)-'account_id' order by start_ms desc),'[]'::jsonb)
 from (select * from planner_private.pomodoro_log where account_id=p_user and start_ms<p_before
       order by start_ms desc limit 500) h
$$;

create function public.plan_commit(p_user uuid, p_revision bigint, p_write text,
 p_state jsonb, p_segments jsonb,p_games jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  changes jsonb;
begin
  if p_revision=0 then
    insert into planner_private.account_plans(account_id,revision,state,last_write)
      values(p_user,1,p_state,p_write) on conflict do nothing;
  else
    update planner_private.account_plans set revision=revision+1,state=p_state,last_write=p_write
      where account_id=p_user and revision=p_revision;
  end if;
  if not found then return false; end if;
  update public.profiles set tutorial=p_state#>>'{lesson,step}'
    where id=p_user and tutorial is distinct from p_state#>>'{lesson,step}';
  insert into planner_private.pomodoro_log(account_id,run,sequence,task_id,phase,round,start_ms,end_ms,finished)
    select p_user,run,sequence,"taskId",phase,round,"start","end",finished
    from jsonb_to_recordset(p_segments) s(run uuid,sequence bigint,"taskId" text,phase text,round smallint,"start" bigint,"end" bigint,finished boolean);
  for changes in select * from jsonb_array_elements(p_games) loop
    if not public.game_commit(p_user,changes) then
      -- Roll back the *entire* change if a concurrent purchase won.
      raise exception using errcode='40001', message='Wallet version changed';
    end if;
  end loop;
  return true;
end $$;
revoke all on function public.plan_read(uuid),public.plan_history(uuid,bigint),
  public.plan_commit(uuid,bigint,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.plan_read(uuid),public.plan_history(uuid,bigint),
  public.plan_commit(uuid,bigint,text,jsonb,jsonb,jsonb) to service_role;
