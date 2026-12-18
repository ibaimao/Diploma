import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";
const origin = process.env.APP_URL ?? "http://localhost:8788";
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname),
  "Use a disposable test stack.",
);
const browsers = [];
const errors = [];
async function device(name) {
  const browser = await launchBrowser(name);
  browsers.push(browser);
  const page = await browser.newPage({
    viewport: { width: 1440, height: 840 },
  });
  page.setDefaultTimeout(18000);
  page.on("pageerror", (error) => errors.push(error.message));
  const field = (name) => page.locator("[name=" + name + "]");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const guide = (key) => page.locator('[data-guide="' + key + '"]').first();
  const api = async (action, data, status = 200) => {
    const url = origin + "/api/account/" + action;
    const r = await (data
      ? page.request.post(url, { headers: { origin }, data })
      : page.request.get(url));
    const result = await r.json();
    assert.equal(r.status(), status, action + " " + (result.error ?? ""));
    return result;
  };
  return {
    page,
    api,
    field,
    button,
    guide,
    act: (key) => guide(key).click(),
    click: (name) => button(name).click(),
    settled: (id) =>
      page.waitForFunction(
        (id) => !sessionStorage.getItem("account." + id + ".plan.pending"),
        id,
      ),
    focus: async () => {
      await page.bringToFront();
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    },
    cell: (day) => page.locator('td.fc-daygrid-day[data-date="' + day + '"]'),
    item: (day, name) =>
      page
        .locator('td.fc-daygrid-day[data-date="' + day + '"] .fc-event')
        .filter({ hasText: name }),
  };
}
try {
  const a = await device("chromium"),
    b = await device("firefox");
  const password = crypto.randomUUID(),
    credentials = { login: "beta-" + password.slice(0, 8), password };
  await a.page.goto(origin);
  for (const [name, value] of Object.entries({
    ...credentials,
    repeat: password,
  }))
    await a.field(name).fill(value);
  await a.click("Создать аккаунт");
  await a.page.getByRole("radio", { name: "Кот" }).check();
  await a.field("name").fill("Лида");
  await a.click("Сохранить профиль");
  await a.click("Пройти обучение");
  await a.page.locator('[data-step="first-add"]').waitFor();
  const { id } = (await a.api("session")).profile;
  const state = async (d) => (await d.api("plan", { id })).plan;
  const game = (d, action = { type: "state" }) =>
    d.api("game", { id, zone: "UTC", ...action });
  await a.settled(id);
  await b.api("login", credentials);
  await b.page.goto(origin);
  await b.click("Продолжить обучение");
  await b.page.locator('[data-step="first-add"]').waitFor();
  await b.click("Завершить обучение досрочно");
  await b.button("Аккаунт").waitFor();
  await b.settled(id);
  await a.page.reload();
  await a.act("nav-calendar");
  await a.act("add-task");
  await a.field("title").fill("Разобрать записи");
  await a.act("save-task");
  await a.page.locator(".unplaced-task").waitFor();
  await a.act("add-task");
  await a.field("title").fill("Прочитать текст");
  await a.act("duration");
  await a.field("minutes").fill("25");
  await a.guide("assisted").check();
  await a.act("save-task");
  const first = a.page.locator(".option-card").first();
  await first.waitFor();
  const day = await first.getAttribute("data-day");
  await a.act("place");
  await a.item(day, "Прочитать текст").waitFor();
  await a.act("add-event");
  await a.field("title").fill("Консультация");
  await a.field("date").fill(day);
  await a.field("start").fill("23:10");
  await a.field("end").fill("23:30");
  await a.field("weekly").check();
  await a.act("save-event");
  await a.item(day, "Консультация").waitFor();
  await a.settled(id);
  const saved = await state(a);
  const task = saved.tasks.find((t) => !t.planned_date);
  assert.equal(saved.tasks.length, 2);
  assert.equal(
    saved.tasks.find((t) => t.planned_date).schedule_blocks.length,
    1,
  );
  console.log(
    "Registration, lesson handoff, tray, smart placement and weekly event",
    day,
  );
  await b.focus();
  await b.act("nav-calendar");
  const chip = b.page.locator(".unplaced-task", { hasText: task.title });
  await chip.waitFor();
  for (let n = 0; n < 3 && !(await b.cell(day).count()); n++)
    await b.act("next-week");
  await b.item(day, "Прочитать текст").waitFor();
  await b.item(day, "Консультация").waitFor();
  await chip.hover();
  const box = await b.cell(day).boundingBox();
  await b.page.mouse.down();
  await b.page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.65, {
    steps: 20,
  });
  await b.page.mouse.up();
  await b.click("Выполнено: " + task.title);
  await b.act("close-day");
  await b.item(day, "Консультация").click();
  await b.click("Удалить событие");
  await b.click("Удалить только это событие");
  await b.item(day, "Консультация").waitFor({ state: "detached" });
  await b.settled(id);
  await a.focus();
  await a.item(day, task.title).waitFor();
  await a.item(day, "Консультация").waitFor({ state: "detached" });
  const moved = await state(a);
  assert.equal(moved.tasks.length, 2);
  assert(
    moved.tasks.some(
      (t) => t.completed && t.id === task.id && t.planned_date === day,
    ),
  );
  assert.deepEqual(moved.events[0].excludedDates, [day]);
  await a.act("next-week");
  await a.page.locator(".fc-event", { hasText: "Консультация" }).waitFor();
  await a.page.reload();
  assert.deepEqual((await state(a)).events, moved.events);
  console.log(
    "Real Firefox drop, completion, recurrence exception, refresh and reload",
  );
  await a.act("nav-timer");
  await a.act("settings");
  for (const key of ["work", "short", "long"]) await a.field(key).fill("1");
  await a.click("Сохранить");
  await a.page.getByText("01:00", { exact: true }).waitFor();
  await a.act("toggle");
  await a.page.locator(".pom-pause").waitFor();
  await a.settled(id);
  const run = (await state(a)).timer.run;
  await b.focus();
  await b.act("nav-timer");
  await b.page.locator(".pom-pause").waitFor();
  assert.equal((await state(b)).timer.run, run);
  await b.act("toggle");
  await b.page.locator(".pom-start").waitFor();
  await a.focus();
  await a.page.locator(".pom-start").waitFor();
  await a.act("toggle");
  await a.page.locator(".pom-pause").waitFor();
  await b.focus();
  await b.page.locator(".pom-pause").waitFor();
  console.log(
    "Shared active timer, pause, resume. Waiting for one real interval",
  );
  for (const d of [a, b])
    await d.page.locator(".pom-short").waitFor({ timeout: 80000 });
  await b.act("toggle");
  await b.page.locator(".pom-start").waitFor();
  const logs = await Promise.all(
    [a, b].map(
      async (d) => (await d.api("plan", { id, history: true })).history,
    ),
  );
  assert.deepEqual(logs[0], logs[1]);
  const work = logs[0].filter((s) => s.run === run && s.phase === "work");
  assert.equal(
    work.reduce((n, r) => n + r.end_ms - r.start_ms, 0),
    60000,
  );
  assert.equal(work.filter((s) => s.finished).length, 1);
  const rewards = await game(a);
  for (const key of ["day-30", "day-60", "week-180", "week-360"])
    assert.equal(rewards.quests.find((q) => q.id === key).progress, 1);
  assert.equal(rewards.balance, 30);
  await b.act("nav-shop");
  await b.click("Головные уборы");
  await b.click("Примерить: Шапка Санты");
  assert.deepEqual((await game(a)).equipped, {});
  await b.click("Купить: Шапка Санты, 10 монет");
  await b.click("Да");
  await b.button("Выбрано: Шапка Санты").waitFor();
  const bought = await game(a);
  assert.equal(bought.balance, 25);
  assert.deepEqual(bought.inventory, ["santa"]);
  assert.deepEqual(await game(a, { type: "buy", item: "santa" }), bought);
  await a.focus();
  await a.page.locator('.pet-outfit [data-item="santa"]').waitFor();
  console.log(
    "Exactly one work minute, both periods, one charge, inventory and outfit",
  );
  await a.click("Аккаунт");
  await a.click("Выйти");
  await a.page.getByRole("heading", { name: "Вход" }).waitFor();
  await a.api("register", {
    ...credentials,
    login: "other-" + password.slice(0, 8),
    repeat: password,
  });
  const second = (await a.api("session")).profile;
  assert.notEqual(second.id, id);
  await a.api("plan", { id }, 403);
  await a.api("plan", { id, history: true }, 403);
  const isolated = (await a.api("plan", { id: second.id })).plan;
  assert.deepEqual(isolated.tasks, []);
  assert.deepEqual(isolated.events, []);
  assert.equal(isolated.minutes, null);
  assert.equal(isolated.timer, null);
  const fresh = await a.api("game", {
    id: second.id,
    type: "state",
    zone: "UTC",
  });
  assert.equal(fresh.balance, 20);
  assert.deepEqual(fresh.inventory, []);
  assert.deepEqual(errors, []);
  console.log("Dual-browser beta and account isolation: PASS");
} finally {
  for (const browser of browsers) await browser.close();
}
