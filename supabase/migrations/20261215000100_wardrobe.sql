-- Additive catalogue update. Keep retired rows for their previous owners.
set search_path = planner_private, pg_catalog;
alter table game_items add column retired integer not null default 0 check(retired in (0,1)),
  add column is_bowl integer not null default 0 check(is_bowl in (0,1));
alter table game_quests drop constraint game_quests_metric_check,
  add constraint game_quests_metric_check check(metric in ('tasks','minutes','cycles','pomodoros','purchases'));

insert into game_quests (id, period, metric, title, target, reward, position) values
 ('week-accessory', 'week', 'purchases', 'Купить аксессуар для питомца', 1, 5, 9)
on conflict (id) do nothing;
insert into game_items (id, category, name, price, art, position) values
 ('pompom', 'hat', 'Красная шапка с помпоном', 30, 'pompom', 31),
 ('western', 'hat', 'Ковбойская шляпа', 70, 'western', 32),
 ('scarf', 'neck', 'Зелёный шарф', 40, 'scarf', 33),
 ('overalls', 'clothes', 'Джинсовый комбинезон', 60, 'overalls', 34),
 ('vest', 'clothes', 'Жилет ковбоя', 75, 'vest', 35),
 ('pajamas', 'clothes', 'Лунная пижама', 65, 'pajamas', 36),
 ('cape', 'clothes', 'Плащ звездочёта', 95, 'cape', 37)
on conflict (id) do nothing;
update game_items set retired=1 where id in ('sky','lilac','jade');
update game_items set is_bowl=1 where id in ('strawberry','moon','flowers');
reset search_path;
