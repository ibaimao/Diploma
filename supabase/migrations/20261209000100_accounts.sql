-- Account data only. Planner data stays on the device.
create schema if not exists planner_private;
revoke all on schema planner_private from public, anon, authenticated;

create function planner_private.login_key(value text) returns text
language sql immutable strict set search_path = '' as $$
  select translate(btrim(value),
    'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
    'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюя')
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  login text not null check (login collate "C" ~ '^[A-Za-zА-Яа-яЁё0-9_.-]{3,32}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 64),
  avatar text check (avatar in ('cat', 'fox', 'koala', 'panda')),
  goal text check (goal in ('study', 'work', 'daily'))
);
create unique index profiles_login_unique on public.profiles (planner_private.login_key(login));
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar, goal) on public.profiles to authenticated;
create policy read_own_profile on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy change_own_profile on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create function planner_private.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  handle text := btrim(new.raw_user_meta_data->>'login');
begin
  insert into public.profiles (id, login, display_name) values (new.id, handle, handle);
  return new;
end
$$;
create trigger planner_new_account after insert on auth.users
  for each row execute function planner_private.new_profile();

create function public.account_login_email(handle text) returns text
language sql stable security definer set search_path = '' as $$
  select u.email from auth.users u join public.profiles p on p.id = u.id
  where planner_private.login_key(p.login) = planner_private.login_key(handle)
$$;

-- Reservations serialize concurrent attempts. Successful authentication releases its own
-- reservation. A failed or interrupted attempt expires after the rolling 15-minute window.
create table planner_private.login_attempts (
  id uuid primary key default gen_random_uuid(),
  account_key text not null,
  ip_key text,
  attempted_at timestamptz not null default clock_timestamp()
);
create index attempts_account on planner_private.login_attempts (account_key, attempted_at);
create index attempts_ip on planner_private.login_attempts (ip_key, attempted_at);
create index attempts_expiry on planner_private.login_attempts (attempted_at);

create function planner_private.reserve_attempt(account text, ip text, record_attempt boolean)
returns uuid language plpgsql set search_path = '' as $$
declare
  cutoff timestamptz;
  reservation uuid := gen_random_uuid();
begin
  -- Lock scopes in a fixed order. Namespaces distinguish Pages from the Auth hook.
  perform pg_advisory_xact_lock(1, hashtext(account));
  if ip is not null then
    perform pg_advisory_xact_lock(2, hashtext(ip));
  end if;
  cutoff := clock_timestamp() - interval '15 minutes';
  delete from planner_private.login_attempts where attempted_at <= cutoff;
  if (select count(*) from planner_private.login_attempts where account_key = account) >= 5
    or (ip is not null and (select count(*) from planner_private.login_attempts where ip_key = ip) >= 25)
    then return null;
  end if;
  if record_attempt then
    insert into planner_private.login_attempts(id, account_key, ip_key) values (reservation, account, ip);
  end if;
  return reservation;
end
$$;

create function public.account_reserve_login(handle text, client_ip inet) returns uuid
language sql security definer set search_path = '' as $$
  select planner_private.reserve_attempt('pages:' || planner_private.login_key(handle),
    'pages:' || host(client_ip), true)
$$;
create function public.account_release_login(reservation uuid) returns void
language sql security definer set search_path = '' as $$
  delete from planner_private.login_attempts where id = reservation and account_key like 'pages:%'
$$;

-- Executed by GoTrue itself, including direct password grants made with an API key.
create function public.account_password_hook(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ip text := nullif(event#>>'{metadata,ip_address}', '');
begin
  if ip is null then
    return jsonb_build_object('decision','reject','message','Missing client IP','should_logout_user',false);
  end if;
  if planner_private.reserve_attempt('auth:' || (event->>'user_id'), 'auth:' || ip,
       not (event->>'valid')::boolean) is null then
    return jsonb_build_object('decision','reject','message','planner_login_limit','should_logout_user',false);
  end if;
  return '{"decision":"continue"}'::jsonb;
end
$$;

revoke all on all functions in schema planner_private from public, anon, authenticated;
revoke all on function public.account_login_email(text), public.account_reserve_login(text,inet),
  public.account_release_login(uuid), public.account_password_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.account_login_email(text), public.account_reserve_login(text,inet),
  public.account_release_login(uuid) to service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.account_password_hook(jsonb) to supabase_auth_admin;
