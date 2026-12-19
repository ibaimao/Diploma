-- The server creates the technical login via the Auth admin API. Apply an
-- independent limit before that call. Registration must never lock a login.
revoke all on planner_private.login_attempts from public, anon, authenticated;
create function public.account_reserve_registration(client_ip inet)
returns boolean language sql strict security definer set search_path = '' as $$
  select planner_private.reserve_attempt(
    'registration:' || gen_random_uuid()::text,
    'registration:' || host(client_ip),
    true
  ) is not null
$$;
revoke all on function public.account_reserve_registration(inet) from public, anon, authenticated;
grant execute on function public.account_reserve_registration(inet) to service_role;

create index sqlite_sources_account_id on planner_private.sqlite_sources(account_id);
