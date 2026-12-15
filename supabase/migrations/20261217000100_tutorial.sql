-- The old profiles retain their balance and do not see a first-run invitation.
alter table public.profiles add column tutorial text not null default 'idle'
  check (tutorial ~ '^[a-z][a-z0-9-]{0,47}$');
alter table public.profiles alter column tutorial set default 'welcome';
grant update (tutorial) on public.profiles to authenticated;

-- The profile, wallet and ledger entry commit as one registration transaction.
create function planner_private.welcome_account() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into planner_private.game_wallets(account_id,balance) values (new.id,20);
  insert into planner_private.game_operations(account_id,operation_key,amount)
    values (new.id,'welcome',20);
  return new;
end
$$;
revoke all on function planner_private.welcome_account() from public, anon, authenticated;
create trigger planner_welcome after insert on public.profiles
  for each row execute function planner_private.welcome_account();
