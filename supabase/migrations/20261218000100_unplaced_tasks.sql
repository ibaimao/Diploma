-- A versioned list for the unplaced tray only. No backfill or changes to profiles.
create table public.unplaced_tasks (
  account_id uuid primary key references public.profiles(id) on delete cascade,
  revision bigint not null check (revision > 0),
  payload text not null check (octet_length(payload) <= 1048576 and json_typeof(payload::json) = 'array')
);
alter table public.unplaced_tasks enable row level security;
revoke all on public.unplaced_tasks from public, anon, authenticated;
grant select, insert, update (revision, payload) on public.unplaced_tasks to authenticated;
create policy own_unplaced_tasks on public.unplaced_tasks for all to authenticated
  using ((select auth.uid()) = account_id)
  with check ((select auth.uid()) = account_id);
