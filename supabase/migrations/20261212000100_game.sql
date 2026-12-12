-- Browser roles have no direct read/write path. The Pages function verifies
-- the session with Auth before calling the two service-only RPCs.
set search_path = planner_private, pg_catalog;
create table game_quests(
  id text primary key, period text not null check(period in ('day','week')),
  metric text not null check(metric in ('tasks','minutes','cycles')),
  title text not null, target integer not null check(target>0),
  reward integer not null check(reward>0), position integer not null
);
create table game_items(
  id text primary key, category text not null check(category in ('coat','hat','neck','clothes','room')),
  name text not null, price integer not null check(price>0),
  art text not null, position integer not null
);
create table game_wallets(
  account_id uuid primary key references public.profiles(id) on delete cascade,
  version bigint not null default 0,
  balance integer not null default 0 check(balance>=0),
  progress jsonb not null default '{}' check(jsonb_typeof(progress)='object'),
  inventory jsonb not null default '[]' check(jsonb_typeof(inventory)='array'),
  equipped jsonb not null default '{}' check(jsonb_typeof(equipped)='object'),
  clock jsonb
);
create table game_creations(
  account_id uuid not null references public.profiles(id) on delete cascade,
  task_id text not null, primary key(account_id,task_id)
);
create table game_operations(
  account_id uuid not null references public.profiles(id) on delete cascade,
  operation_key text not null, amount integer not null check(amount<>0),
  created_at timestamptz not null default clock_timestamp(),
  primary key(account_id,operation_key)
);
alter table game_wallets enable row level security;
alter table game_operations enable row level security;
alter table game_creations enable row level security;
alter table game_quests enable row level security;
alter table game_items enable row level security;
revoke all on game_wallets, game_operations, game_creations, game_quests, game_items from public, anon, authenticated;

-- seed
insert into game_quests (id, period, metric, title, target, reward, position) values
 ('day-task', 'day', 'tasks', 'Записать новую задачу', 1, 10, 1),
 ('day-30', 'day', 'minutes', 'Заниматься 30 минут', 30, 20, 2),
 ('day-60', 'day', 'minutes', 'Заниматься 60 минут', 60, 40, 3),
 ('day-cycle', 'day', 'cycles', 'Выполнить полный цикл из 4 Помодоро', 1, 50, 4),
 ('week-tasks', 'week', 'tasks', 'Записать 7 новых задач', 7, 70, 5),
 ('week-180', 'week', 'minutes', 'Заниматься 180 минут', 180, 100, 6),
 ('week-360', 'week', 'minutes', 'Заниматься 360 минут', 360, 150, 7),
 ('week-cycles', 'week', 'cycles', 'Выполнить 4 полных цикла Помодоро', 4, 200, 8)
on conflict (id) do nothing;
insert into game_items (id, category, name, price, art, position) values
 ('ginger', 'coat', 'Рыжий окрас', 30, 'ginger', 1),
 ('silver', 'coat', 'Серебристый окрас', 50, 'silver', 2),
 ('smoke', 'coat', 'Дымчатый окрас', 80, 'smoke', 3),
 ('cream', 'coat', 'Кремовый окрас', 40, 'cream', 4),
 ('tuxedo', 'coat', 'Чёрно-белый окрас', 100, 'tuxedo', 5),
 ('tabby', 'coat', 'Полосатый окрас', 120, 'tabby', 6),
 ('santa', 'hat', 'Шапка Санты', 10, 'santa', 7),
 ('sky', 'hat', 'Голубая шапка', 30, 'sky', 8),
 ('berry', 'hat', 'Ягодный берет', 50, 'berry', 9),
 ('heart', 'neck', 'Кулон с сердцем', 20, 'heart', 10),
 ('bow', 'neck', 'Бантик', 40, 'bow', 11),
 ('bell', 'neck', 'Золотой бубенчик', 60, 'bell', 12),
 ('mint', 'clothes', 'Мятный свитер', 30, 'mint', 13),
 ('sun', 'clothes', 'Солнечная кофта', 50, 'sun', 14),
 ('snow', 'clothes', 'Свитер со снежинкой', 70, 'snow', 15),
 ('strawberry', 'room', 'Клубничная миска', 10, 'strawberry', 16),
 ('moon', 'room', 'Лунная миска', 40, 'moon', 17),
 ('flowers', 'room', 'Миска с ромашками', 60, 'flowers', 18),
 ('pine', 'hat', 'Еловая шапка', 40, 'pine', 19),
 ('lilac', 'hat', 'Сиреневая шапка', 70, 'lilac', 20),
 ('night', 'hat', 'Звёздный колпак', 90, 'night', 21),
 ('silk', 'neck', 'Лиловый бант', 50, 'silk', 22),
 ('star', 'neck', 'Подвеска со звездой', 80, 'star', 23),
 ('jade', 'neck', 'Нефритовое сердце', 90, 'jade', 24),
 ('marine', 'clothes', 'Морская тельняшка', 45, 'marine', 25),
 ('rose', 'clothes', 'Розовый свитер', 65, 'rose', 26),
 ('winter', 'clothes', 'Зимняя кофта', 80, 'winter', 27),
 ('yarn', 'room', 'Клубок пряжи', 20, 'yarn', 28),
 ('garland', 'room', 'Звёздная гирлянда', 80, 'garland', 29),
 ('fish', 'room', 'Игрушечная рыбка', 50, 'fish', 30)
on conflict (id) do nothing;
-- end seed
reset search_path;

create function public.game_read(p_user uuid, p_task text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  insert into planner_private.game_wallets(account_id) values(p_user) on conflict do nothing;
  return (select jsonb_build_object(
    'wallet', to_jsonb(w) - 'account_id',
    'counted', exists(select 1 from planner_private.game_creations where account_id=p_user and task_id=p_task),
    'quests', coalesce((select jsonb_agg(to_jsonb(q)-'position' order by position,id) from planner_private.game_quests q),'[]'),
    'items', coalesce((select jsonb_agg(to_jsonb(i)-'position' order by position,id) from planner_private.game_items i),'[]')
  ) from planner_private.game_wallets w where w.account_id=p_user);
end
$$;

create function public.game_commit(p_user uuid, p_changes jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  w jsonb := p_changes->'wallet';
  delta integer;
begin
  select coalesce(sum(amount),0) into delta
    from jsonb_to_recordset(p_changes->'operations') as op(amount integer);
  -- The version predicate serializes updates. If another request won, the
  -- caller re-reads both the wallet and the deduplication key before retrying.
  update planner_private.game_wallets set
      version=version+1, balance=balance+delta, progress=w->'progress',
      inventory=w->'inventory', equipped=w->'equipped', clock=w->'clock'
    where account_id=p_user and version=(w->>'version')::bigint
      and balance+delta=(w->>'balance')::integer;
  if not found then return false; end if;
  if p_changes ? 'task' then
    insert into planner_private.game_creations values(p_user,p_changes->>'task');
  end if;
  insert into planner_private.game_operations(account_id,operation_key,amount)
    select p_user, op.key, op.amount
    from jsonb_to_recordset(p_changes->'operations') as op(key text,amount integer);
  return true;
end
$$;
revoke all on function public.game_read(uuid,text), public.game_commit(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.game_read(uuid,text), public.game_commit(uuid,jsonb) to service_role;
