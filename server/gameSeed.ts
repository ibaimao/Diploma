// The same initial rows are seeded by the PostgreSQL migration.
// A different display order or an additional entry only requires a data change.
export const seedGame = `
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
`;

// Also applied to pre-existing SQLite catalogues, once, in the schema upgrade.
export const wardrobeSeed = `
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
`;
