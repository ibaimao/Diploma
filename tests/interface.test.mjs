import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

let environment;
let server;
let container;
let root;
let App;
let model;
let storage;
let time;
let dates;
let editors;
let act;
let createElement;
let createRoot;

before(async () => {
  environment = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  globalThis.window = environment.window;
  globalThis.document = environment.window.document;
  globalThis.HTMLElement = environment.window.HTMLElement;
  globalThis.Element = environment.window.Element;
  globalThis.getComputedStyle = environment.window.getComputedStyle.bind(
    environment.window,
  );
  globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0);
  globalThis.cancelAnimationFrame = clearTimeout;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  ({ act, createElement } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  // Load the real TSX modules without starting an HTTP or preview server.
  server = await createServer({
    cacheDir: "node_modules/.vite-test-interface",
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  ({ App } = await server.ssrLoadModule("/src/app/App.tsx"));
  model = await server.ssrLoadModule("/src/features/tasks/taskModel.ts");
  storage = await server.ssrLoadModule("/src/features/tasks/taskStorage.ts");
  time = await server.ssrLoadModule("/src/shared/time.ts");
  dates = await server.ssrLoadModule("/src/features/tasks/taskDates.ts");
  scheduling = await server.ssrLoadModule(
    "/src/features/calendar/scheduling.ts",
  );
  editors = await server.ssrLoadModule("/src/features/tasks/TaskEditor.tsx");
  globalThis.FormData = environment.window.FormData;
  environment.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
beforeEach(async (t) => {
  // Keep the morning slots used by the fixtures in the future at any run time.
  t.mock.timers.enable({ apis: ["Date"], now: +new Date("2026-12-08T07:15") });
  window.localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(() => root.render(createElement(App)));
});
afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
});
after(async () => {
  await server?.close();
  environment?.window.close();
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

function getNavigationButton(label) {
  const button = container.querySelector(`nav button[aria-label="${label}"]`);
  assert.ok(button, `Navigation button missing: ${label}`);
  return button;
}

test("Only the five requested sections appear in icon navigation", () => {
  assert.deepEqual(
    [...container.querySelectorAll("nav button")].map((button) =>
      button.getAttribute("aria-label"),
    ),
    [
      "Задачи на день",
      "Календарь",
      "Таймер Pomodoro",
      "Задания за монетки",
      "Магазин предметов",
    ],
  );
  assert.equal(container.querySelectorAll('[aria-current="page"]').length, 1);
  assert.equal(
    getNavigationButton("Задачи на день").getAttribute("aria-current"),
    "page",
  );
  assert.equal(container.querySelector(".nav-label"), null);
});

test("Fresh storage starts empty with current local clock and unchanged scroll structure", () => {
  assert.equal(container.querySelectorAll(".task-card").length, 0);
  assert.equal(
    container.querySelector(".room-date > span:last-child").textContent,
    new Date().toLocaleTimeString("ru-RU", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  const region = container.querySelector('.tasks-paper[role="region"]');
  assert.equal(region.tabIndex, 0);
  const header = container.querySelector(".tasks-header");
  assert.ok(header.contains(container.querySelector("#tasks-title")));
  assert.ok(header.contains(container.querySelector(".add-task-button")));
  assert.equal(region.contains(header), false);
  assert.equal(region.contains(container.querySelector(".pet-room")), false);
});

test("The pet room shows the supplied cat picture with a text alternative", () => {
  const pictures = container.querySelectorAll(".pet-room img");
  assert.equal(pictures.length, 1);
  assert.match(pictures[0].getAttribute("src"), /cat-room.*\.jpg$/);
  assert.match(pictures[0].alt, /Кот сидит у окна/);
});

for (const label of [
  "Задания за монетки",
  "Магазин предметов",
]) {
  test(`${label}: navigation shows the game balance only on game screens`, async () => {
    const button = getNavigationButton(label);
    await act(() => button.click());
    assert.equal(button.getAttribute("aria-current"), "page");
    assert.equal(container.querySelector(".workspace h1").textContent, label);
    assert.ok(container.querySelector(".coin-balance"));
    assert.equal(container.querySelector(".feature-placeholder"), null);
    assert.equal(container.querySelectorAll(".task-card").length, 0);
    assert.ok(container.querySelector(".pet-room"));
    await act(() => getNavigationButton("Задачи на день").click());
    assert.equal(container.querySelector(".coin-balance"), null);
    assert.equal(container.querySelectorAll(".task-card").length, 0);
  });
}

function click(text) {
  const target = [...container.querySelectorAll("button,[role=switch]")].find(
    (node) =>
      node.textContent === text || node.getAttribute("aria-label") === text,
  );
  assert.ok(target, `Missing control: ${text}`);
  return act(() => target.click());
}
function fill(name, value) {
  const input = container.querySelector(`[name="${name}"]`);
  assert.ok(input, `Missing field: ${name}`);
  input.value = value;
}
async function save() {
  await act(() =>
    container
      .querySelector("form")
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
}
async function remount() {
  await act(() => root.unmount());
  root = createRoot(container);
  await act(() => root.render(createElement(App)));
}
async function add(title = "Подготовить доклад") {
  await click("Добавить задачу");
  fill("title", title);
  fill("category", "Учёба");
  await save();
}
function stored() {
  return storage.createTaskRepository(window.localStorage).load();
}
function today() {
  return time.localDay(new Date());
}
function input(overrides = {}) {
  return {
    title: "Задача",
    category: "",
    planned_date: today(),
    estimated_minutes: null,
    deadline: null,
    priority: "none",
    ...overrides,
  };
}
async function seed(tasks) {
  storage.createTaskRepository(window.localStorage).save(tasks);
  await remount();
}
async function advanced(props = {}) {
  await act(() =>
    root.render(
      createElement(editors.AdvancedTaskEditor, {
        day: today(),
        onClose() {},
        onSave(value) {
          storage
            .createTaskRepository(window.localStorage)
            .save([model.createTask(value)]);
          return true;
        },
        ...props,
      }),
    ),
  );
}
function titles() {
  return [...container.querySelectorAll(".task-card .task-title-button")].map(
    (node) => node.textContent,
  );
}

test("Quick add defaults to today, null duration/deadline, no priority or manual color", async () => {
  assert.equal(container.querySelector('[aria-label="Выбранный день"]'), null);
  assert.equal(container.querySelector(".overdue-heading"), null);
  assert.equal(
    container.querySelector('[aria-labelledby="overdue-title"]'),
    null,
  );
  await click("Добавить задачу");
  assert.equal(container.querySelectorAll('[role="switch"]:checked').length, 0);
  for (const name of [
    "hours",
    "minutes",
    "deadline_time",
    "planned_date",
    "priority",
    "color",
  ])
    assert.equal(container.querySelector(`[name="${name}"]`), null);
  assert.equal(
    [...container.querySelectorAll("button")].some(
      (node) => node.textContent === "Отмена",
    ),
    false,
  );
  assert.ok(container.querySelector(".editor-close"));
  assert.ok(container.querySelector(".editor-save"));
  fill("title", "Быстрая задача");
  await save();
  const task = stored()[0];
  assert.equal(task.planned_date, today());
  assert.equal(task.deadline, null);
  assert.equal(task.estimated_minutes, null);
  assert.equal(task.priority, "none");
  assert.equal(task.actual_minutes, 0);
  assert.deepEqual(task.schedule_blocks, []);
  assert.equal(Object.hasOwn(task, "color"), false);
  assert.ok(container.querySelector(".task-card--blue"));
  assert.equal(container.querySelector(".task-schedule"), null);
  await remount();
  assert.deepEqual(stored(), [task]);
});

test("Quick toggles show time fields; disabled values are null even after entering them", async () => {
  await click("Добавить задачу");
  fill("title", "Со временем");
  await click("Добавить время выполнения");
  fill("hours", "1");
  fill("minutes", "15");
  await click("Выполнить до определённого времени");
  assert.equal(container.querySelector('[name="deadline_time"]').type, "time");
  assert.equal(container.querySelector('[name="deadline_date"]'), null);
  fill("deadline_time", "23:59");
  await save();
  assert.equal(stored()[0].estimated_minutes, 75);
  assert.deepEqual(stored()[0].deadline, dates.exactDeadline(today(), "23:59"));
  await click("Добавить задачу");
  fill("title", "Без времени");
  await click("Добавить время выполнения");
  fill("minutes", "40");
  await click("Добавить время выполнения");
  await click("Выполнить до определённого времени");
  fill("deadline_time", "08:00");
  await click("Выполнить до определённого времени");
  await save();
  assert.equal(stored()[1].estimated_minutes, null);
  assert.equal(stored()[1].deadline, null);
});

test("Edit preserves ID and actual time, and priority automatically changes card color", async () => {
  await add();
  const original = stored()[0];
  for (const [priority, color] of Object.entries(model.priorityColors)) {
    await click("Открыть: Подготовить доклад");
    await click("Редактировать");
    await click(model.priorityLabels[priority === "none" ? "low" : priority]);
    await save();
    assert.ok(container.querySelector(`.task-card--${color}`));
    assert.equal(stored().length, 1);
    assert.equal(stored()[0].id, original.id);
    assert.equal(stored()[0].priority, priority);
    assert.equal(stored()[0].actual_minutes, 0);
  }
  await click("Открыть: Подготовить доклад");
  await click("Редактировать");
  fill("title", "Исправленный доклад");
  await click("Добавить время выполнения");
  fill("minutes", "45");
  await save();
  await remount();
  assert.equal(stored()[0].estimated_minutes, 45);
  assert.deepEqual(titles(), ["Исправленный доклад"]);
});

test("Ordering is daily unfinished → overdue → completed, with completion/undo persisted", async () => {
  const late = model.createTask(
    input({
      title: "Просроченная",
      planned_date: "2000-01-01",
      deadline: {
        kind: "datetime",
        at: new Date(Date.now() - 60000).toISOString(),
      },
    }),
    "late",
  );
  const first = model.createTask(input({ title: "Первая" }), "first");
  const second = model.createTask(input({ title: "Вторая" }), "second");
  await seed([first, late, second]);
  assert.deepEqual(titles(), ["Первая", "Вторая", "Просроченная"]);
  await click("Выполнено: Первая");
  assert.deepEqual(titles(), ["Вторая", "Просроченная", "Первая"]);
  assert.ok(
    container.querySelector(".task-card--completed .task-title-button"),
  );
  assert.deepEqual(
    [...container.querySelectorAll(".tasks-paper h2")].map(
      (node) => node.textContent,
    ),
    ["Просроченные задачи", "Выполненные задачи"],
  );
  await click("Выполнено: Просроченная");
  assert.equal(container.querySelector(".overdue-heading"), null);
  assert.equal(
    container.querySelector('[aria-labelledby="overdue-title"]'),
    null,
  );
  assert.deepEqual(titles(), ["Вторая", "Просроченная", "Первая"]);
  await remount();
  const completedList = container.querySelector('[aria-labelledby="completed-title"]');
  assert.equal(completedList.querySelectorAll(".task-card--completed").length, 2);
  assert.equal(stored().find((task) => task.id === "late").planned_date, "2000-01-01");
  await click("Выполнено: Первая");
  assert.deepEqual(titles(), ["Первая", "Вторая", "Просроченная"]);
  await click("Выполнено: Просроченная");
  assert.ok(container.querySelector(".overdue-heading"));
  assert.deepEqual(titles(), ["Первая", "Вторая", "Просроченная"]);
  assert.equal(container.querySelectorAll(".task-card--completed").length, 0);
  assert.equal(container.querySelector("#completed-title"), null);
  assert.ok(stored().every((task) => task.actual_minutes === 0));
});

test("Active tasks from past planned days remain visible without changing their calendar date", async () => {
  await seed([
    model.createTask(
      input({
        title: "Сегодня",
        deadline: { kind: "date", date: "2099-12-31" },
      }),
      "now",
    ),
    model.createTask(
      input({ title: "Будущая", planned_date: "2099-12-31" }),
      "future",
    ),
    model.createTask(
      input({ title: "Прошлая без дедлайна", planned_date: "2000-01-01" }),
      "past",
    ),
  ]);
  assert.deepEqual(titles(), ["Сегодня", "Прошлая без дедлайна"]);
  assert.equal(stored().length, 3);
  assert.equal(container.querySelector(".overdue-heading"), null);
  await click("Календарь");
  assert.equal(container.querySelectorAll("dialog,input,select").length, 0);
  await click("Задачи на день");
  assert.deepEqual(titles(), ["Сегодня", "Прошлая без дедлайна"]);
});

test("No empty overdue section after deleting the last late task; deletion and close are safe", async () => {
  await seed([
    model.createTask(
      input({
        title: "Поздняя",
        deadline: { kind: "date", date: "2000-01-01" },
      }),
      "late",
    ),
  ]);
  await click("Открыть: Поздняя");
  await click("Редактировать");
  await click("Удалить");
  await click("Вернуться к задаче");
  assert.equal(stored().length, 1);
  await click("Закрыть форму");
  assert.equal(stored().length, 1);
  await click("Открыть: Поздняя");
  await click("Редактировать");
  await click("Удалить");
  await click("Удалить навсегда");
  assert.deepEqual(stored(), []);
  assert.equal(container.querySelector(".overdue-heading"), null);
  await remount();
  assert.deepEqual(titles(), []);
});

test("Advanced form has optional estimate/deadline, date-only deadline and independent planned day", async () => {
  await advanced();
  assert.equal(container.querySelectorAll('[role="switch"]:checked').length, 0);
  fill("title", "Из календаря");
  fill("planned_date", "2027-02-10");
  await click("Высокий");
  await click("Добавить срок выполнения");
  assert.equal(container.querySelector('[name="deadline_time"]'), null);
  fill("deadline_date", "2027-02-12");
  await save();
  assert.equal(stored()[0].planned_date, "2027-02-10");
  assert.deepEqual(stored()[0].deadline, { kind: "date", date: "2027-02-12" });
  assert.equal(stored()[0].priority, "high");
  assert.equal(stored()[0].estimated_minutes, null);
});

test("Advanced exact time can be disabled independently; disabled deadline removes all its values", async () => {
  let captured;
  await advanced({
    onSave(value) {
      captured = value;
      return true;
    },
  });
  fill("title", "Точное время");
  await click("Добавить срок выполнения");
  fill("deadline_date", "2027-02-12");
  await click("Указать точное время");
  fill("deadline_time", "14:30");
  await save();
  assert.deepEqual(
    captured.deadline,
    dates.exactDeadline("2027-02-12", "14:30"),
  );
  await click("Указать точное время");
  await save();
  assert.deepEqual(captured.deadline, { kind: "date", date: "2027-02-12" });
  await click("Указать точное время");
  fill("deadline_time", "14:30");
  await click("Добавить срок выполнения");
  await save();
  assert.equal(captured.deadline, null);
});

test("Editing can clear estimate and deadline while preserving actual time and removing timed placement", async () => {
  const task = {
    ...model.createTask(
      input({
        estimated_minutes: 70,
        deadline: { kind: "datetime", at: new Date().toISOString() },
      }),
      "task",
    ),
    actual_minutes: 23,
    schedule_blocks: [
      {
        id: "block",
        starts_at: new Date(today() + "T10:00").toISOString(),
        ends_at: new Date(today() + "T11:00").toISOString(),
      },
    ],
  };
  await seed([task]);
  await click("Открыть: Задача");
  await click("Редактировать");
  await click("Добавить время выполнения");
  await click("Добавить срок выполнения");
  await save();
  const edited = stored()[0];
  assert.equal(edited.estimated_minutes, null);
  assert.equal(edited.deadline, null);
  assert.equal(edited.actual_minutes, 23);
  assert.deepEqual(edited.schedule_blocks, []);
});

test("Optional values validate only when enabled; invalid title, date, time or duration cannot be saved", async () => {
  for (const invalid of [
    { title: " " },
    { estimated_minutes: 0 },
    { estimated_minutes: -1 },
    { estimated_minutes: 0.5 },
    { planned_date: "2027-02-30" },
    { priority: "invalid" },
    { deadline: "" },
    { deadline: { kind: "date", date: "2027-02-30" } },
  ])
    assert.throws(() => model.createTask(input(invalid)));
  assert.throws(() => dates.exactDeadline(today(), "24:00"));
  await click("Добавить задачу");
  fill("title", "Задача");
  await click("Добавить время выполнения");
  await save();
  assert.match(
    container.querySelector("dialog [role=alert]").textContent,
    /больше нуля/,
  );
  assert.equal(stored().length, 0);
  fill("minutes", "-1");
  await save();
  assert.equal(stored().length, 0);
  await click("Добавить время выполнения");
  await click("Выполнить до определённого времени");
  await save();
  assert.equal(stored().length, 0);
});

test("Date-only deadline includes the entire local day across offsets and DST; null never becomes overdue", () => {
  const originalTZ = process.env.TZ;
  try {
    for (const zone of ["Asia/Novosibirsk", "America/New_York", "UTC"]) {
      process.env.TZ = zone;
      const task = model.createTask(
        input({ deadline: { kind: "date", date: "2026-03-08" } }),
      );
      assert.equal(
        model.isOverdue(task, new Date("2026-03-08T23:59:59.999")),
        false,
        zone,
      );
      assert.equal(
        model.isOverdue(task, new Date("2026-03-09T00:00:00")),
        true,
        zone,
      );
      assert.equal(
        model.isOverdue(
          { ...task, completed: true },
          new Date("2026-03-09T12:00:00"),
        ),
        false,
      );
      assert.equal(
        model.isOverdue(
          { ...task, deadline: null },
          new Date("2099-01-01T12:00:00"),
        ),
        false,
      );
    }
    process.env.TZ = "America/New_York";
    assert.equal(
      dates.deadlineAt({ kind: "date", date: "2026-03-08" }) -
        new Date("2026-03-08T00:00:00").getTime() +
        1,
      23 * 3600000,
    );
    assert.throws(() => dates.exactDeadline("2026-03-08", "02:30"));
    const exact = model.createTask(
      input({
        deadline: { kind: "datetime", at: "2026-11-15T10:00:00+07:00" },
      }),
    );
    assert.equal(
      model.isOverdue(exact, new Date("2026-11-15T03:00:00Z")),
      false,
    );
    assert.equal(
      model.isOverdue(exact, new Date("2026-11-15T03:00:00.001Z")),
      true,
    );
  } finally {
    if (originalTZ === undefined) delete process.env.TZ;
    else process.env.TZ = originalTZ;
  }
});

function legacyTask(overrides = {}) {
  return {
    id: "legacy",
    title: "Старая задача",
    category: "Учёба",
    deadline: new Date().toISOString(),
    estimated_minutes: 75,
    actual_minutes: 12,
    color: "coral",
    completed: false,
    ...overrides,
  };
}
function writeLegacy(tasks) {
  const raw = JSON.stringify({ version: 1, tasks });
  window.localStorage.setItem(storage.LEGACY_TASKS_KEY, raw);
  return raw;
}

test("V1 migration preserves all tasks, IDs, statuses, actual/estimated times and exact deadline, retaining original backup", async () => {
  const old = ["coral", "peach", "sage", "blue"].map((color, index) =>
    legacyTask({ id: `old-${index}`, color, completed: index === 1 }),
  );
  const backup = writeLegacy(old);
  await remount();
  const tasks = stored();
  assert.equal(tasks.length, 4);
  tasks.forEach((task, index) => {
    assert.equal(task.id, old[index].id);
    assert.equal(task.title, old[index].title);
    assert.equal(task.category, old[index].category);
    assert.equal(task.estimated_minutes, 75);
    assert.equal(task.actual_minutes, 12);
    assert.equal(task.completed, old[index].completed);
    assert.deepEqual(task.deadline, {
      kind: "datetime",
      at: old[index].deadline,
    });
    assert.equal(
      task.planned_date,
      time.localDay(new Date(old[index].deadline)),
    );
    assert.equal(model.priorityColors[task.priority], old[index].color);
    assert.deepEqual(task.schedule_blocks, []);
    assert.equal(Object.hasOwn(task, "color"), false);
  });
  assert.equal(window.localStorage.getItem(storage.LEGACY_TASKS_KEY), backup);
  assert.equal(
    JSON.parse(window.localStorage.getItem(storage.TASKS_KEY)).version,
    2,
  );
  assert.deepEqual(stored(), tasks);
  storage.createTaskRepository(window.localStorage).save([]);
  await remount();
  assert.deepEqual(stored(), []); // Backup must never resurrect deleted tasks.
});

test("Legacy date-only values migrate as dates; partial or failed migration never overwrites the backup", () => {
  writeLegacy([legacyTask({ deadline: "2026-11-15" })]);
  assert.deepEqual(stored()[0].deadline, { kind: "date", date: "2026-11-15" });
  window.localStorage.clear();
  const backup = writeLegacy([
    legacyTask(),
    legacyTask({ id: "broken", estimated_minutes: -1 }),
  ]);
  assert.throws(() => stored());
  assert.equal(window.localStorage.getItem(storage.TASKS_KEY), null);
  assert.equal(window.localStorage.getItem(storage.LEGACY_TASKS_KEY), backup);
  const raw = JSON.stringify({ version: 1, tasks: [legacyTask()] });
  const repository = storage.createTaskRepository({
    getItem(key) {
      return key === storage.LEGACY_TASKS_KEY ? raw : null;
    },
    setItem() {
      throw new Error("Quota exceeded");
    },
  });
  assert.throws(() => repository.load(), /Quota/);
});

test("Corrupt storage is reported without overwrite; unknown versions and duplicate IDs fail safely", async () => {
  window.localStorage.setItem(storage.TASKS_KEY, "damaged");
  const backup = writeLegacy([legacyTask()]);
  await remount();
  assert.ok(container.querySelector('[role="alert"]'));
  assert.equal(
    container.querySelector('[aria-label="Добавить задачу"]').disabled,
    true,
  );
  assert.equal(window.localStorage.getItem(storage.TASKS_KEY), "damaged");
  assert.equal(window.localStorage.getItem(storage.LEGACY_TASKS_KEY), backup);
  window.localStorage.setItem(
    storage.TASKS_KEY,
    JSON.stringify({ version: 99, tasks: [] }),
  );
  assert.throws(() => stored());
  const task = model.createTask(input(), "same");
  assert.throws(() =>
    storage.createTaskRepository(window.localStorage).save([task, task]),
  );
});

test("Failed write keeps modal open and existing tasks intact", async () => {
  await add();
  const original = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => {
    throw new Error("Quota exceeded");
  };
  try {
    await click("Открыть: Подготовить доклад");
    await click("Редактировать");
    fill("title", "Не сохранено");
    await save();
    assert.ok(container.querySelector("dialog"));
    assert.equal(stored()[0].title, "Подготовить доклад");
    assert.ok(container.querySelector("dialog [role=alert]"));
  } finally {
    window.Storage.prototype.setItem = original;
  }
});

test("Storage events refresh other tabs; edits read latest saved list", async () => {
  await add();
  const first = stored()[0];
  storage
    .createTaskRepository(window.localStorage)
    .save([
      ...stored(),
      { ...first, id: "other-tab", title: "Другая вкладка" },
    ]);
  await act(() =>
    window.dispatchEvent(
      new window.StorageEvent("storage", { key: storage.TASKS_KEY }),
    ),
  );
  assert.equal(container.querySelectorAll(".task-card").length, 2);
  await click("Выполнено: Подготовить доклад");
  assert.equal(stored().length, 2);
  assert.equal(stored()[0].completed, true);
});

test("Closing by cross or Escape discards unsaved task without creating a duplicate", async () => {
  await click("Добавить задачу");
  fill("title", "Не сохранять");
  await click("Закрыть форму");
  assert.equal(container.querySelector("dialog"), null);
  assert.deepEqual(stored(), []);
  await click("Добавить задачу");
  fill("title", "Не сохранять тоже");
  await act(() =>
    container
      .querySelector("dialog")
      .dispatchEvent(new window.Event("cancel", { cancelable: true })),
  );
  assert.equal(container.querySelector("dialog"), null);
  assert.deepEqual(stored(), []);
});

test("Task selection sorts by real deadlines stably without mutating storage order", () => {
  const now = new Date("2027-02-10T10:00:00");
  const tasks = [
    model.createTask(
      input({ planned_date: "2027-02-10", title: "Без дедлайна" }),
      "none",
    ),
    model.createTask(
      input({
        planned_date: "2027-02-10",
        deadline: { kind: "date", date: "2027-02-10" },
      }),
      "end",
    ),
    model.createTask(
      input({
        planned_date: "2027-02-10",
        deadline: dates.exactDeadline("2027-02-10", "11:00"),
      }),
      "early",
    ),
    model.createTask(input({ planned_date: "2027-02-10" }), "none2"),
  ];
  assert.deepEqual(
    model.selectTasks(tasks, "2027-02-10", now).daily.map((task) => task.id),
    ["early", "end", "none", "none2"],
  );
  assert.deepEqual(
    tasks.map((task) => task.id),
    ["none", "end", "early", "none2"],
  );
});

let scheduling;

test("Calendar switches week/month, navigates periods and keeps the selected date", async () => {
  await click("Календарь");
  assert.ok(container.querySelector(".fc-dayGridWeek-view"));
  await click("Следующий период");
  const week = container.querySelector(".fc-day[data-date]").dataset.date;
  await click("Месяц");
  assert.ok(container.querySelector(".fc-dayGridMonth-view"));
  await click("Неделя");
  assert.equal(
    container.querySelector(".fc-day[data-date]").dataset.date,
    week,
  );
  await click("Месяц");
  const monthTitle = () => container.querySelector(".calendar-dates h2").textContent;
  const initialMonth = monthTitle();
  await click("Следующий период");
  assert.notEqual(monthTitle(), initialMonth);
  await click("Предыдущий период");
  assert.equal(monthTitle(), initialMonth);
  await click("Неделя");
  await click("Следующий период");
  await click("Следующий период");
  await click("Сегодня");
  assert.ok(container.querySelector(".fc-day-today"));
});
test("Manual creation saves to the unplaced list, with creation settings on subsequent edits", async () => {
  await click("Календарь");
  await add("Календарная задача");
  assert.equal(container.querySelector("dialog"), null);
  assert.equal(container.querySelector(".placement-banner"), null);
  assert.equal(
    container.querySelector(".unscheduled h2").textContent,
    "Неразмещенные задачи",
  );
  assert.equal(
    container.querySelector(".unplaced-task").textContent,
    "Календарная задача",
  );
  const id = stored()[0].id;
  assert.equal(stored()[0].planned_date, null);
  assert.deepEqual(stored()[0].schedule_blocks, []);
  assert.equal(stored().length, 1);
  await remount();
  await click("Календарь");
  await click("Календарная задача");
  await click("Редактировать");
  assert.equal(container.querySelectorAll(".planning-method input").length, 2);
  assert.equal(container.querySelector(".reschedule-actions"), null);
  assert.equal(container.querySelector("[name=planned_date]"), null);
  fill("title", "Новое название");
  await click("Сохранить");
  assert.equal(stored().length, 1);
  assert.equal(stored()[0].id, id);
  assert.equal(stored()[0].planned_date, null);
  assert.equal(stored()[0].title, "Новое название");
  assert.equal(container.querySelector(".placement-banner"), null);
});
test("Manual gaps respect spillover, point appointments, repeats, breaks and exact deadlines", () => {
  const day = "2027-06-07";
  const task = model.createTask(
    input({
      planned_date: null,
      estimated_minutes: 75,
      deadline: dates.exactDeadline(day, "14:25"),
    }),
  );
  const previous = model.createTask(input({ estimated_minutes: 75 }));
  const point = model.createTask(input({ planned_date: day }));
  const tasks = scheduling.placeTask(
    [previous, point, task],
    previous.id,
    "2027-06-06",
    "23:35",
    [],
  );
  const busy = scheduling.placeTask(tasks, point.id, day, "07:00", []);
  const events = [
    {
      id: "weekly",
      date: "2027-05-31",
      weekly: true,
      start: "08:25",
      end: "10:00",
    },
    {
      id: "annual",
      date: "2026-06-07",
      yearly: true,
      start: "11:24",
      end: "13:00",
    },
  ];
  const clock = (at) => time.localDateTime(new Date(at)).slice(11);
  const gaps = (settings) =>
    scheduling
      .manualGaps(task, day, busy, events, settings)
      .map(({ start, end }) => [clock(start), clock(end)]);
  assert.deepEqual(gaps(), [
    ["01:00", "07:00"],
    ["13:00", "14:25"],
  ]);
  assert.deepEqual(gaps({ work: 60, short: 5, long: 15 }), [
    ["01:00", "07:00"],
    ["07:01", "08:25"],
    ["10:00", "11:24"],
    ["13:00", "14:25"],
  ]);
  assert.deepEqual(scheduling.manualGaps(task, "2027-06-08", [], []), []);
  assert.deepEqual(
    scheduling.manualGaps(task, day, busy, [
      { date: day, start: "01:00", end: "15:00" },
    ]),
    [],
  );
});
test("Untimed drops append in order, even after reload, without changing daily priority", () => {
  const day = today();
  const existing = model.createTask(input({ priority: "low" }));
  const first = model.createTask(
    input({ planned_date: null, priority: "high" }),
  );
  const last = model.createTask(
    input({ planned_date: null, priority: "medium" }),
  );
  const next = scheduling.placeTask(
    [last, first, existing],
    first.id,
    day,
    null,
    [],
  );
  storage
    .createTaskRepository(window.localStorage)
    .save(scheduling.placeTask(next, last.id, day, null, []));
  const ids = (today) =>
    model.sortForSchedule(stored(), today).map((task) => task.id);
  assert.deepEqual(ids(), [existing.id, first.id, last.id]);
  assert.deepEqual(ids(day), [first.id, last.id, existing.id]);
  const moved = scheduling.placeTask(stored(), last.id, day, "09:15", []);
  assert.equal(moved[0].day_tail_order, undefined);
  assert.equal(model.sortForSchedule(moved)[0].id, last.id);
});
test("A temporary move round-trips the original time, metadata and working history across reloads", () => {
  const day = "2027-06-07";
  const repo = storage.createTaskRepository(window.localStorage);
  for (const [estimate, start] of [
    [null, "08:45"],
    [75, "12:00"],
    [75, null],
  ]) {
    const task = model.createTask(
      input({
        planned_date: day,
        estimated_minutes: estimate,
        note: "Глава 2",
        priority: "high",
      }),
    );
    task.actual_minutes = 13;
    const [placed] = scheduling.placeTask([task], task.id, day, start, []);
    const pending = model.unplaceTask([placed], task.id, {
      ...placed,
      category: "Практика",
    });
    repo.save(pending);
    const [saved] = repo.load();
    assert.equal(saved.planned_date, null);
    assert.equal(saved.planned_start, undefined);
    assert.deepEqual(saved.schedule_blocks, []);
    assert.deepEqual(
      saved.previous_placement.schedule_blocks,
      placed.schedule_blocks,
    );
    if (start) {
      const other = model.createTask(input({ planned_date: day }));
      const busy = scheduling.placeTask(
        [...repo.load(), other],
        other.id,
        day,
        start,
        [],
      );
      assert.throws(
        () => scheduling.restorePlacement(busy, task.id, []),
        /занято/,
      );
      assert.ok(busy[0].previous_placement);
      const afterDeletion = model.deleteTask(busy, other.id);
      assert.doesNotThrow(() =>
        scheduling.restorePlacement(afterDeletion, task.id, []),
      );
    }
    repo.save(scheduling.restorePlacement(repo.load(), task.id, []));
    assert.deepEqual(
      repo.load(),
      JSON.parse(JSON.stringify([{ ...placed, category: "Практика" }])),
    );
    const moved = scheduling.placeTask(
      pending,
      task.id,
      "2027-06-08",
      start,
      [],
    );
    assert.equal(moved[0].previous_placement, undefined);
    assert.equal(moved[0].actual_minutes, 13);
  }
});
test("Manual placement preserves estimates, deadline, category and completion; reload and both sections use the same storage", async () => {
  const today = time.localDay(new Date());
  const task = model.createTask(
    input({ planned_date: null, estimated_minutes: 120 }),
    "manual",
  );
  await seed([task]);
  const next = scheduling.placeTask(stored(), task.id, today, "10:00", []);
  storage.createTaskRepository(window.localStorage).save(next);
  await remount();
  assert.deepEqual(titles(), [task.title]);
  assert.equal(stored()[0].schedule_blocks.length, 1);
  await click("Выполнено: Задача");
  await click("Календарь");
  assert.ok(container.querySelector(".calendar-completed"));
  await remount();
  await click("Календарь");
  assert.ok(container.querySelector(".calendar-completed"));
});
test("Exact deadlines reject late starts and overruns; rejected placement never mutates saved task", () => {
  const task = model.createTask(
    input({
      planned_date: null,
      estimated_minutes: 120,
      deadline: dates.exactDeadline("2027-11-20", "18:00"),
    }),
    "deadline",
  );
  const placed = scheduling.placeTask(
    [task],
    task.id,
    "2027-11-20",
    "15:00",
    [],
  );
  assert.equal(time.localDateTime(new Date(placed[0].schedule_blocks[0].ends_at)), "2027-11-20T17:30");
  for (const [day, at] of [
    ["2027-11-20", "17:00"],
    ["2027-11-21", "10:00"],
  ])
    assert.throws(
      () => scheduling.placeTask([task], task.id, day, at, []),
      /после срока выполнения/,
    );
  assert.equal(task.planned_date, null);
  assert.equal(task.schedule_blocks.length, 0);
  assert.throws(
    () => scheduling.placeTask(placed, task.id, "2027-11-20", "17:00", []),
    /закончится позже/,
  );
});
test("Date deadline includes local day boundary; no duration creates a date only, no fake interval", () => {
  const task = model.createTask(
    input({
      estimated_minutes: 60,
      deadline: { kind: "date", date: "2027-11-20" },
    }),
    "date",
  );
  const result = scheduling.placeTask(
    [task],
    task.id,
    "2027-11-20",
    "22:50",
    [],
  );
  assert.equal(
    time.localDay(new Date(result[0].schedule_blocks[0].ends_at)),
    "2027-11-21",
  );
  assert.throws(
    () => scheduling.placeTask([task], task.id, "2027-11-20", "23:30", []),
    /после срока выполнения/,
  );
  const noEstimate = { ...task, estimated_minutes: null };
  const dateOnly = scheduling.placeTask(
    [noEstimate],
    task.id,
    "2027-11-20",
    null,
    [],
  );
  assert.equal(dateOnly[0].planned_date, "2027-11-20");
  assert.deepEqual(dateOnly[0].schedule_blocks, []);
  assert.throws(
    () => scheduling.placeTask([noEstimate], task.id, "2027-11-21", null, []),
    /после срока выполнения/,
  );
  const unlimited = { ...noEstimate, deadline: null };
  assert.equal(
    scheduling.placeTask([unlimited], task.id, "2099-12-31", null, [])[0]
      .planned_date,
    "2099-12-31",
  );
});
test("Conflicts include confirmed tasks, weekly classes and blocks crossing midnight; adjacent intervals allowed", () => {
  const task = model.createTask(input({ estimated_minutes: 120 }), "a");
  const other = { ...task, id: "b" };
  const event = {
    id: "class",
    title: "Занятие",
    date: "2027-11-20",
    start: "10:00",
    end: "12:00",
    weekly: true,
  };
  assert.throws(
    () => scheduling.placeTask([task], "a", "2027-11-27", "11:00", [event]),
    /фиксированным/,
  );
  assert.doesNotThrow(() =>
    scheduling.placeTask([task], "a", "2027-11-27", "12:00", [event]),
  );
  const placed = scheduling.placeTask(
    [task, other],
    "a",
    "2027-11-20",
    "23:00",
    [],
  );
  assert.throws(
    () => scheduling.placeTask(placed, "b", "2027-11-21", "00:00", []),
    /другой задачей/,
  );
  assert.throws(
    () =>
      scheduling.assertEventFree(
        {
          ...event,
          date: "2027-11-21",
          start: "00:30",
          end: "02:00",
          weekly: false,
        },
        placed,
        [],
      ),
    /пересекается/,
  );
});
test("Fixed events persist, reject overlaps between repeating series, and corrupt storage is retained", () => {
  const event = {
    id: "class",
    title: "Занятие",
    date: "2027-11-20",
    start: "10:00",
    end: "12:00",
    weekly: true,
  };
  scheduling.saveEvents(window.localStorage, [event]);
  assert.deepEqual(scheduling.loadEvents(window.localStorage), [event]);
  assert.throws(
    () =>
      scheduling.assertEventFree(
        { ...event, id: "another", date: "2027-11-27" },
        [],
        [event],
      ),
    /пересекаются/,
  );
  window.localStorage.setItem(scheduling.EVENTS_KEY, "broken");
  assert.throws(() => scheduling.loadEvents(window.localStorage));
  assert.equal(window.localStorage.getItem(scheduling.EVENTS_KEY), "broken");
});

test("Editing a placed task cannot move its end past a deadline or into a fixed event", async () => {
  const day = time.localDay(new Date());
  const task = model.createTask(
    input({ planned_date: null, estimated_minutes: 120 }),
    "edit-placement",
  );
  const [placed] = scheduling.placeTask([task], task.id, day, "10:00", []);
  await seed([placed]);
  await click("Открыть: Задача");
  await click("Редактировать");
  await click("Добавить срок выполнения");
  fill("deadline_date", day);
  await click("Указать точное время");
  fill("deadline_time", "11:00");
  await save();
  assert.ok(container.querySelector("dialog [role=alert]"));
  assert.equal(stored()[0].deadline, null);
  assert.deepEqual(stored()[0].schedule_blocks, placed.schedule_blocks);
  await click("Добавить срок выполнения");
  scheduling.saveEvents(window.localStorage, [
    {
      id: "class",
      title: "Лекция",
      date: day,
      start: "12:30",
      end: "14:00",
      weekly: false,
    },
  ]);
  fill("hours", "3");
  await save();
  assert.ok(container.querySelector("dialog"));
  assert.equal(stored()[0].estimated_minutes, 120);
});

test("Fixed event form creates, edits and deletes a series with persistence", async () => {
  await click("Календарь");
  await click("Добавить событие");
  fill("title", "Семинар");
  fill("start", "10:00");
  fill("end", "11:00");
  await act(() => container.querySelector('[name="weekly"]').click());
  await save();
  assert.equal(container.querySelector("dialog"), null);
  assert.equal(scheduling.loadEvents(window.localStorage)[0].weekly, true);
  await act(() => container.querySelector(".fc-event").click());
  fill("title", "Семинар по математике");
  await save();
  assert.equal(
    scheduling.loadEvents(window.localStorage)[0].title,
    "Семинар по математике",
  );
  await act(() => container.querySelector(".fc-event").click());
  await click("Удалить событие");
  assert.equal(scheduling.loadEvents(window.localStorage).length, 1);
  await click("Отмена");
  assert.equal(scheduling.loadEvents(window.localStorage).length, 1);
  await click("Удалить событие");
  await click("Удалить все повторения");
  assert.deepEqual(scheduling.loadEvents(window.localStorage), []);
});

test("Editing date-only placement cannot bypass the deadline", () => {
  const task = model.createTask(
    input({
      planned_date: "2027-11-20",
      estimated_minutes: null,
      deadline: { kind: "date", date: "2027-11-20" },
    }),
    "date-edit",
  );
  assert.throws(
    () =>
      model.editTask([task], task.id, { ...task, planned_date: "2027-11-21" }),
    /после срока выполнения/,
  );
  assert.equal(task.planned_date, "2027-11-20");
});

test("Both grids order task titles by deadline on the planned date", async () => {
  const day = today();
  await seed([
    model.createTask(input({ title: "Без срока" })),
    model.createTask(input({ title: "Вечер", deadline: dates.exactDeadline(day, "19:00") })),
    model.createTask(input({ title: "Утро", deadline: dates.exactDeadline(day, "09:00") })),
  ]);
  await click("Календарь");
  for (const mode of ["Неделя", "Месяц"]) {
    await click(mode);
    const cell = container.querySelector(`.fc-daygrid-day[data-date="${day}"]`);
    assert.ok(cell.classList.contains("fc-day-today"));
    assert.deepEqual(
      [...cell.querySelectorAll(".fc-event")].map((event) => event.textContent.trim()),
      ["Утро", "Вечер", "Без срока"],
    );
  }
});

test("The completion message follows the visible day list and keeps completed cards accessible", async () => {
  const message = () => container.querySelector(".all-complete");
  assert.equal(message(), null);
  await add("Доклад");
  assert.equal(message(), null);
  await click("Выполнено: Доклад");
  assert.equal(message().textContent, "Ура! Все задачи выполнены!");
  assert.equal(container.querySelector("#completed-title"), null);
  assert.ok(container.querySelector('[aria-label="Выполненные задачи"] .task-checkbox'));
  await click("Выполнено: Доклад");
  assert.equal(message(), null);
});

test("A carried task moves to overdue at the deadline and keeps its calendar interval", () => {
  const task = model.createTask(input({
    planned_date: "2027-03-01",
    deadline: dates.exactDeadline("2027-03-03", "12:00"),
    estimated_minutes: 30,
  }), "carry");
  const placed = scheduling.placeTask([task], task.id, task.planned_date, "10:15", []);
  const before = structuredClone(placed);
  const day = "2027-03-03";
  assert.deepEqual(model.selectTasks(placed, day, new Date(day + "T11:59:59")).daily, placed);
  const after = model.selectTasks(placed, day, new Date(day + "T12:00:01"));
  assert.deepEqual(after.daily, []);
  assert.deepEqual(after.overdue, placed);
  assert.deepEqual(placed, before);
});

test("Annual events use the same calendar date and reserve only a complete interval", () => {
  const event = { id: "annual", title: "Встреча", date: "2028-02-29", start: "", end: "", weekly: false, yearly: true };
  assert.equal(scheduling.occursOn(event, "2024-02-29"), false);
  assert.equal(scheduling.occursOn(event, "2029-02-28"), false);
  assert.equal(scheduling.occursOn(event, "2029-03-01"), false);
  assert.equal(scheduling.occursOn(event, "2032-02-29"), true);
  const task = model.createTask(input({ estimated_minutes: 30 }), "slot");
  for (const times of [{ start: "", end: "" }, { start: "10:00", end: "" }, { start: "", end: "11:00" }]) {
    const occurrence = { ...event, ...times };
    scheduling.saveEvents(window.localStorage, [occurrence]);
    assert.deepEqual(scheduling.loadEvents(window.localStorage), [occurrence]);
    assert.doesNotThrow(() => scheduling.placeTask([task], task.id, "2032-02-29", "10:15", [occurrence]));
  }
  const timed = { ...event, start: "10:00", end: "11:00" };
  assert.throws(() => scheduling.placeTask([task], task.id, "2032-02-29", "10:15", [timed]), /занято/);
  assert.throws(() => scheduling.assertEventFree(timed, [], [
    { ...timed, id: "weekly", date: "2028-03-01", yearly: false, weekly: true },
  ]), /пересекаются/);
});

test("Pomodoro restores the correct phase after several cycles in the background", async () => {
  const { advance, defaults, freshSession } = await server.ssrLoadModule(
    "/src/features/timer/pomodoro.ts",
  );
  const minute = 60_000;
  const start = Date.UTC(2026, 11, 8, 9);
  const session = { ...freshSession(defaults), endsAt: start + 25 * minute };
  const cycleMinutes = 4 * 25 + 3 * 5 + 15;
  const now = start + (2 * cycleMinutes + 27) * minute;
  assert.deepEqual(advance(session, defaults, now), {
    started: true,
    phase: "short",
    round: 1,
    remaining: 3 * minute,
    duration: 5 * minute,
    endsAt: now + 3 * minute,
  });
});

test("Slot suggestions fit the selected day, current time, recurring events, other tasks and deadline", () => {
  const day = "2027-06-07";
  const now = new Date(day + "T08:00:10");
  const task = model.createTask(input({ estimated_minutes: 25, deadline: dates.exactDeadline(day, "11:00") }), "target");
  const busy = model.createTask(input({ estimated_minutes: 35 }), "busy");
  const tasks = scheduling.placeTask([task, busy], busy.id, day, "10:00", []);
  const event = { id: "class", title: "Лекция", date: "2027-05-31", weekly: true, start: "08:35", end: "10:00" };
  const slots = [...scheduling.suggestSlot(task, day, tasks, [event], now)];
  // Breakfast must fit before the lecture. The existing task includes one break.
  assert.equal(slots.length, 0);
  const later = { ...task, deadline: dates.exactDeadline(day, "11:05") };
  const [only] = scheduling.suggestSlot(later, day, tasks, [event], now);
  assert.deepEqual(only, { day, start: +new Date(day+"T10:40"), end: +new Date(day+"T11:05") });
  assert.equal(scheduling.suggestSlot(task, day, [], [], now).next().value.start, +new Date(day+"T08:01"));
  assert.equal(scheduling.suggestSlot(task, day, [], [], new Date(day + "T23:59")).next().done, true);
});

test("The title limit applies to new and renamed tasks while legacy names round-trip intact", () => {
  const title = "🐈".repeat(120);
  const legacy = { ...model.createTask(input({ title })), title: title + "я" };
  assert.throws(() => model.createTask(input({ title: legacy.title })), /120/);
  const repo = storage.createTaskRepository(window.localStorage);
  repo.save([legacy]);
  const [edited] = model.editTask(repo.load(), legacy.id, { ...legacy, note: "Текст" });
  assert.equal(edited.title, legacy.title);
  assert.throws(() => model.editTask([edited], edited.id, { ...edited, title: title + "б" }), /120/);
});

test("Overlong legacy notes and categories are cleared independently with a restorable backup", () => {
  const valid = model.createTask(input({ category: "А".repeat(40), note: "🙂".repeat(1000) }));
  const raw = JSON.stringify({version: 2, tasks: [valid, { ...valid, id: "long-note", note: valid.note + "X" },
    {...valid, id: "long-category", category: valid.category + "X" }]});
  const repo = storage.createTaskRepository(window.localStorage);
  window.localStorage.setItem(storage.TASKS_KEY, raw);
  const cleaned = repo.load();
  assert.equal(cleaned[0].note, valid.note);
  assert.equal(cleaned[1].note, undefined);
  assert.equal(cleaned[1].category, valid.category);
  assert.equal(cleaned[2].note, valid.note);
  assert.equal(cleaned[2].category, "");
  assert.deepEqual(repo.load(), cleaned);
  assert.equal(window.localStorage.getItem(storage.TASKS_KEY + ".before-text-limits"), raw);
});

test("Past tasks can be viewed and annotated but not newly scheduled, moved or restored into the past", () => {
  const past = model.createTask(input({planned_date: "2026-12-07"}));
  const [changed] = model.editTask([past], past.id, {...past, note: "Запись из истории"});
  assert.equal(changed.note, "Запись из истории");
  const task = model.createTask(input());
  assert.throws(() => model.editTask([task], task.id, {...task, planned_date: past.planned_date}), /прошлом/);
  assert.throws(() => model.editTask([task], task.id, task, undefined, "07:00"), /прошлом/);
  const [early] = scheduling.placeTask([task], task.id, today(), "07:00", [], undefined, new Date(today() + "T06:00"));
  const pending = model.unplaceTask([early], early.id, early);
  assert.throws(() => scheduling.restorePlacement(pending, early.id, []), /прошлом/);
  assert.equal(pending[0].previous_placement.planned_start, "07:00");
});

test("A skipped weekly date survives reload and corrupt exceptions fail without overwriting storage", () => {
  const event = {id: "lecture", title: "Курс", date: today(), weekly: true, start: "", end: ""};
  const remaining = scheduling.removeEvent([event], event.id, today(), "one");
  const store = window.localStorage;
  scheduling.saveEvents(store, remaining);
  assert.deepEqual(scheduling.loadEvents(store), remaining);
  assert.equal(scheduling.occursOn(remaining[0], today()), false);
  assert.equal(scheduling.occursOn(remaining[0], "2026-12-15"), true);
  for (const excludedDates of [1, [undefined], ["2027-02-31"]])
    assert.throws(() => scheduling.saveEvents(store, [{...event, excludedDates}]));
  assert.deepEqual(scheduling.loadEvents(store), remaining);
});

test("Events share the 120-grapheme task title limit on save, including pasted emoji", () => {
  const event = {
    id: "event",
    date: today(),
    start: "",
    end: "",
    weekly: false,
    title: "🐈‍⬛".repeat(120),
  };
  const store = window.localStorage;
  scheduling.saveEvents(store, [event]);
  assert.throws(
    () => scheduling.saveEvents(store, [{ ...event, title: event.title + "Я" }]),
    /120/,
  );
  assert.deepEqual(scheduling.loadEvents(store), [event]);
});

test("Merging an account tray keeps local placements and edits, and does not resurrect moved records", async () => {
  const { mergeTray } = await server.ssrLoadModule(
    "/src/features/tasks/unplacedSync.ts",
  );
  const first = { id: "1", planned_date: null, title: "Доклад" };
  const second = { ...first, id: "2" };
  const third = { ...first, id: "3" };
  const placed = { ...first, planned_date: "2026-12-24" };
  const edited = { ...second, title: "Глава 2" };
  assert.deepEqual(mergeTray([first], [], [first, second]), [first, second]);
  assert.deepEqual(
    mergeTray([first, second], [first, second], [edited, third]),
    [edited, third],
  );
  assert.deepEqual(
    mergeTray([placed, edited], [first, second], [first, second, third]),
    [placed, edited, third],
  );
  assert.deepEqual(mergeTray([], [first], [first, second]), [second]);
});
