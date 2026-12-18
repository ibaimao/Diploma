import type { Section } from "../../app/Navigation";

// A step with an action is advanced by the guide only after its result is visible.
// All other steps explain the highlighted control and can be read at one's own pace.
interface Step {
  id: string;
  target: string;
  text: string;
  action?: boolean;
  optional?: string;
}
export const point = (name: string) => '[data-guide="' + name + '"]';
const tip = (
  id: string,
  target: string,
  text: string,
  action = false,
): Step => ({ id, target, text, action });
const ask = (id: string, target: string, text: string) =>
  tip(id, target, text, true);
const title = '[data-field="title"]';
const taskSave = point("save-task");
const chapters: { name: string; section: Section; steps: Step[] }[] = [
  {
    name: "Первая задача",
    section: "calendar",
    steps: [
      ask(
        "first-add",
        point("add-task"),
        "Давай добавим твою первую задачу! Нажми сюда.",
      ),
      tip(
        "first-title",
        title,
        "Что нужно сделать? Напиши своё дело или «Прочитать несколько страниц книги».",
      ),
      tip(
        "first-note",
        point("note"),
        "Заметка — место для деталей. Например, с какой страницы начать. Это поле можно пропустить.",
      ),
      tip(
        "first-category",
        '[data-field="category"]',
        "Категория объединяет похожие дела. Например, «Книги» или «Учёба».",
      ),
      tip(
        "first-priority",
        point("priority"),
        "Цвет показывает важность дела. Красный — высокий приоритет. Нажми выбранный кружок ещё раз, чтобы снять выбор.",
      ),
      tip(
        "first-duration",
        point("duration"),
        "Здесь можно указать, сколько времени займёт дело. Для чтения может хватить 15 минут.",
      ),
      tip(
        "first-deadline",
        point("deadline"),
        "Срок выполнения — когда дело уже должно быть готово. Можно выбрать дату или точное время.",
      ),
      tip(
        "first-method",
        point("method"),
        "Оставь «Разместить вручную». Так задача попадёт в список без даты.",
      ),
      tip(
        "first-keep",
        point("keep"),
        "Учебные записи исчезнут в конце. Если это твоё настоящее дело, поставь галочку, чтобы оставить его в плане.",
      ),
      ask("first-save", taskSave, "Нажми «Сохранить»."),
      ask(
        "first-open",
        ".unplaced-task",
        "Вот твоя задача в разделе «Неразмещенные задачи». Нажми на название, чтобы открыть карточку.",
      ),
      ask(
        "first-edit",
        point("edit"),
        "Здесь видны все детали. Открой «Редактировать», чтобы изменить их.",
      ),
      ask(
        "first-update",
        taskSave,
        "Можешь поправить название или другие поля. Нажми «Сохранить», даже если всё устраивает.",
      ),
      ask(
        "first-list",
        point("nav-tasks"),
        "Перейди в «Задачи на день». Там есть и дела, для которых пока не выбрана дата.",
      ),
      ask(
        "first-check",
        point("task-check"),
        "Квадратик справа отмечает дело выполненным. Поставь галочку у своей первой задачи.",
      ),
      tip(
        "first-done",
        point("task-check"),
        "Отлично! Первая задача выполнена!",
      ),
    ],
  },
  {
    name: "Календарь",
    section: "calendar",
    steps: [
      ask(
        "calendar",
        point("nav-calendar"),
        "Открой календарь. Посмотрим, как распределить дела по дням.",
      ),
      tip(
        "week",
        ".fc-col-header",
        "Каждый столбец — день недели. Мы добавили несколько примеров. Цвета показывают приоритет.",
      ),
      ask(
        "week-next",
        point("next-week"),
        "Стрелками можно листать недели. Перейди на следующую неделю.",
      ),
      tip(
        "drag",
        ".unplaced-task",
        "Перетащи «Полить цветы» на нужный день. На телефоне удерживай задачу перед переносом. Можно просто посмотреть и нажать «Далее».",
      ),
      ask(
        "day-open",
        "th[data-date] [data-navlink]",
        "Нажми на дату вверху столбца, чтобы открыть расписание этого дня.",
      ),
      tip(
        "day-see",
        ".schedule-date",
        "Здесь собраны дела выбранного дня. Сначала идут дела со временем, ниже — остальные и выполненные.",
      ),
      ask(
        "day-add",
        point("day-add"),
        "Давай запишем дело прямо на эту дату. Нажми «Добавить задачу».",
      ),
      tip(
        "day-title",
        title,
        "Назови дело. Например, «Вернуть книгу в библиотеку».",
      ),
      tip(
        "day-start",
        'label:has([name="start"])',
        "Время начала можно оставить пустым. Тогда дело останется на выбранной дате без точного времени.",
      ),
      ask(
        "day-save",
        taskSave,
        "Сохрани задачу на этот день. Оставить её в своём плане можно галочкой над кнопкой.",
      ),
      tip(
        "day-move",
        point("task-open"),
        "Для переноса в карточке есть «Редактировать» → «Изменить дату выполнения вручную». Задача вернётся в список для перетаскивания.",
      ),
      ask("day-close", point("close-day"), "Закрой расписание дня крестиком."),
      tip(
        "event-about",
        point("add-event"),
        "Задача — это дело, которое нужно выполнить. Событие — это то, что происходит в определённое время, например занятие, встреча или приём у врача.",
      ),
      ask("event-add", point("add-event"), "Нажми «Добавить событие»."),
      tip(
        "event-title",
        title,
        "Введи название пробного события, например «Занятие по рисованию».",
      ),
      tip(
        "event-date",
        'label:has([name="date"])',
        "Проверь дату. Если укажешь начало и конец, планировщик оставит это время свободным от задач.",
      ),
      tip(
        "event-repeat",
        'label:has([name="weekly"])',
        "Для регулярных встреч есть повтор каждую неделю или каждый год. Сейчас его можно пропустить.",
      ),
      ask(
        "event-save",
        point("save-event"),
        "Сохрани событие. Учебный пример удалится после обучения, если не поставить галочку.",
      ),
    ],
  },
  {
    name: "Подбор времени",
    section: "calendar",
    steps: [
      tip(
        "smart-about",
        point("add-task"),
        "Не знаешь, когда лучше выполнить задачу? Планировщик может помочь найти для неё свободное время.",
      ),
      ask(
        "smart-add",
        point("add-task"),
        "Нажми «Добавить задачу». Поищем время сразу в нескольких днях.",
      ),
      tip(
        "smart-title",
        title,
        "Для какого дела найти время? Например, «Разобрать фотографии».",
      ),
      ask(
        "smart-duration",
        point("duration"),
        "Включи «Добавить время выполнения». Для подбора нужна длительность.",
      ),
      tip(
        "smart-length",
        point("length"),
        "Сколько времени нужно на работу? Введи, например, 20 минут. Перерывы Pomodoro добавятся автоматически.",
      ),
      ask(
        "smart-method",
        point("method"),
        "Выбери «Помочь подобрать время». Можно дополнительно указать срок выполнения.",
      ),
      ask(
        "smart-save",
        taskSave,
        "Нажми «Сохранить», чтобы увидеть свободное время. Пока ты не выберешь вариант, задача не появится в календаре.",
      ),
      tip(
        "smart-options",
        ".option-card .proposed",
        "В каждой карточке — расписание дня. Твоя задача выделена цветом, рядом указано время среди других дел.",
      ),
      tip(
        "smart-more",
        point("more"),
        "Хочешь сравнить? Нажми «Подобрать другое время». Стрелками можно вернуться к предыдущим вариантам.",
      ),
      ask(
        "smart-place",
        point("place"),
        "Выбери удобный вариант и нажми «Разместить» в его карточке.",
      ),
      tip(
        "smart-result",
        ".placed-task",
        "Задача появилась здесь. Календарь сразу открыл нужную неделю.",
      ),
    ],
  },
  {
    name: "Pomodoro",
    section: "timer",
    steps: [
      ask(
        "timer",
        point("nav-timer"),
        "Нажми на часы, чтобы открыть Pomodoro.",
      ),
      tip(
        "timer-about",
        ".pom-dial",
        "Pomodoro помогает сосредоточиться на одном деле. Ты работаешь определённое время, а затем делаешь небольшой перерыв.",
      ),
      ask(
        "timer-pick",
        point("choose-task"),
        "Нажми «Выбрать задачу». В этом списке есть дела на сегодня.",
      ),
      ask(
        "timer-choice",
        point("picker") + " button",
        "Выбери задачу для тренировки. Учебный таймер не повлияет на время занятий и награды.",
      ),
      ask("timer-start", point("toggle"), "Запусти таймер кнопкой «Старт»."),
      ask(
        "timer-pause",
        point("toggle"),
        "Теперь нажми «Пауза». Ждать конца раунда не нужно.",
      ),
      ask(
        "timer-resume",
        point("toggle"),
        "Нажми «Старт» ещё раз, чтобы продолжить с места остановки.",
      ),
      ask(
        "timer-reset",
        point("reset"),
        "Нажми «Сброс», чтобы остановить отсчёт и вернуться к первому раунду.",
      ),
      tip(
        "timer-rounds",
        point("rounds"),
        "Четыре рабочих раунда составляют цикл. После первых трёх — короткий отдых, после четвёртого — длинный.",
      ),
      ask(
        "timer-settings",
        point("settings"),
        "Нажми на шестерёнку, чтобы посмотреть длительность работы и отдыха.",
      ),
      tip(
        "timer-minutes",
        point("durations"),
        "Обычно это 25 минут работы, 5 минут отдыха и 15 минут длинного перерыва. Настройки тренировки останутся только здесь.",
      ),
      ask("timer-close", point("timer-close"), "Закрой настройки крестиком."),
    ],
  },
  {
    name: "Твой помощник",
    section: "timer",
    steps: [
      tip(
        "pet",
        point("room"),
        "А это твой помощник! Его внешний вид ещё в разработке. В будущих обновлениях появятся милая 3D-графика, уютная комната, анимации и новые аксессуары.",
      ),
      tip(
        "pet-coins",
        point("room"),
        "Уже сейчас можно менять внешность котика. Вещи для него продаются за заработанные монеты.",
      ),
    ],
  },
  {
    name: "Задания",
    section: "rewards",
    steps: [
      ask(
        "rewards",
        point("nav-rewards"),
        "Перейди к заданиям за монетки — нажми на кубок.",
      ),
      tip(
        "daily",
        point("quests-day") + " h2",
        "Ежедневные задания обновляются в местную полночь. Монеты за выполненные задания остаются у тебя.",
      ),
      tip(
        "progress",
        ".quest-progress",
        "Полоска показывает прогресс. Пиши новые задачи и работай с Pomodoro. Засчитываются рабочие минуты и полные циклы из четырёх раундов.",
      ),
      tip(
        "weekly",
        point("quests-week") + " h2",
        "Еженедельные задания учитывают те же занятия всю неделю. Новый отсчёт начинается в понедельник в 00:00.",
      ),
      tip(
        "coins",
        point("balance"),
        "Выполняя задания, ты получаешь монетки. Их можно потратить на новые вещи для твоего питомца!",
      ),
    ],
  },
  {
    name: "Магазин",
    section: "shop",
    steps: [
      ask(
        "shop",
        point("nav-shop"),
        "Открой магазин. Покупать вещи во время обучения необязательно.",
      ),
      tip(
        "coats",
        point("category-coat"),
        "Здесь выбирают окрас котика. Первая карточка в каждой категории возвращает стандартный вид.",
      ),
      ask(
        "neck",
        point("category-neck"),
        "Нажми на кулон. В этой категории — украшения для шеи и шарфы.",
      ),
      ask(
        "clothes",
        point("category-clothes"),
        "Открой одежду по значку футболки.",
      ),
      ask(
        "bowls",
        point("category-room"),
        "Открой раздел с мисками и игрушками для комнаты.",
      ),
      ask(
        "hats",
        point("category-hat"),
        "Открой головные уборы. Здесь можно примерить шапки и береты.",
      ),
      ask(
        "try",
        '[data-base="false"] ' + point("try"),
        "Нажми на понравившийся предмет, чтобы посмотреть, как он будет выглядеть на твоём котике.",
      ),
      ask(
        "cancel",
        point("end-preview"),
        "Посмотри на котика. Чтобы закончить бесплатную примерку и вернуть прежний вид, нажми крестик внизу.",
      ),
      {
        ...ask(
          "buy",
          point("price"),
          "Цена указана под вещью. Если хочешь потратить монеты, нажми на цену. Можно выбрать другую категорию.",
        ),
        optional: "Пропустить покупку",
      },
      {
        ...ask(
          "confirm",
          point("confirmation") + " .editor-actions",
          "«Да» подтверждает покупку за настоящие монеты планировщика. «Нет» отменяет её.",
        ),
        optional: "Пропустить покупку",
      },
      tip(
        "owned",
        '[data-base="false"] ' + point("equip"),
        "Вещь куплена и уже надета. Чтобы надеть её снова, нажми «Выбрать». Повторно платить не нужно.",
      ),
      tip(
        "remove",
        '[data-base="true"] ' + point("equip"),
        "Первая карточка снимает вещь. Если под ней уже стоит «Выбрано», включён стандартный вариант.",
      ),
    ],
  },
];
export const steps = chapters.flatMap((chapter, index) =>
  chapter.steps.map((s) => ({
    ...s,
    chapter: index,
    name: chapter.name,
    section: chapter.section,
  })),
);
export const stepIndex = (key: string) => steps.findIndex((s) => s.id === key);
export function initialSection(key: string): Section {
  if (["first-list", "first-update", "first-open", "first-edit"].includes(key))
    return "calendar";
  if (["first-check", "first-done", "calendar"].includes(key)) return "tasks";
  if (key === "timer") return "calendar";
  if (key === "rewards") return "timer";
  if (key === "shop") return "rewards";
  return steps[stepIndex(key)]?.section ?? "tasks";
}

// Uncommitted interactions restart at the nearest safe point, never by
// submitting a form, starting a clock or confirming a purchase in code.
export function checkpoint(key: string) {
  if (
    /^first-(title|note|category|priority|duration|deadline|method|keep|save)$/.test(
      key,
    )
  )
    return "first-add";
  if (["first-edit", "first-update"].includes(key)) return "first-open";
  if (key.startsWith("day-") && !["day-move", "day-close"].includes(key))
    return "day-open";
  if (["day-move", "day-close"].includes(key)) return "event-about";
  if (key.startsWith("event-") && key !== "event-about") return "event-add";
  if (
    key.startsWith("smart-") &&
    !["smart-result", "smart-about"].includes(key)
  )
    return "smart-add";
  if (/^timer-(choice|start|pause|resume|reset)$/.test(key))
    return "timer-pick";
  if (["timer-minutes", "timer-close"].includes(key)) return "timer-settings";
  if (key === "cancel") return "try";
  if (key === "confirm") return "buy";
  return key;
}
