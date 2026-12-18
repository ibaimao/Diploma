import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";
const origin = process.env.APP_URL ?? "http://localhost:8788";
assert(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const api = async (action, body) => {
    const url = origin + "/api/account/" + action;
    const r = await (body
      ? page.request.post(url, { headers: { origin }, data: body })
      : page.request.get(url));
    assert.equal(r.status(), 200);
    return r.json();
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const password = crypto.randomUUID(),
    login = "legacy-" + password.slice(0, 8);
  await api("register", { login, password, repeat: password });
  const { id } = (await api("session")).profile;
  await api("profile", { id, avatar: "fox", name: "Тест", planning_areas: [] });
  await api("tutorial", { id, step: "done" });
  const read = () => api("plan", { id });
  const tray = {
    id: "stable",
    title: "Новый текст",
    category: "",
    planned_date: null,
    estimated_minutes: null,
    completed: false,
    priority: "none",
    deadline: null,
    schedule_blocks: [],
    actual_minutes: 0,
  };
  await api("plan", {
    id,
    revision: (await read()).revision,
    zone: "UTC",
    write: crypto.randomUUID(),
    patch: { tasks: [tray] },
  });
  const backup = {
    tasks: [
      { ...tray, title: "Старый текст" },
      {
        ...tray,
        id: "local",
        planned_date: "2026-12-10",
        title: "Дело на день",
      },
    ],
    events: [
      {
        id: "one",
        date: "2026-12-10",
        weekly: true,
        start: "11:00",
        end: "12:00",
        title: "Кружок",
        excludedDates: ["2026-12-17"],
      },
    ],
    minutes: { work: 42, short: 3, long: 20 },
  };
  await page.goto(origin);
  assert.equal(await page.title(), "Планировщик с питомцем");
  await button("Аккаунт").waitFor();
  await page.evaluate(
    ({ id, backup }) => {
      const prefix = "account." + id + ".study-planner.";
      localStorage.setItem(
        prefix + "tasks.v2",
        JSON.stringify({ version: 2, tasks: backup.tasks }),
      );
      localStorage.setItem(
        prefix + "events.v1",
        JSON.stringify({ version: 1, events: backup.events }),
      );
      localStorage.setItem(
        prefix + "pomodoro.minutes",
        JSON.stringify(backup.minutes),
      );
    },
    { id, backup },
  );
  await page.reload();
  await click("Аккаунт");
  await click("Изменить профиль");
  await page.locator(".plan-transfer summary").click();
  assert.equal((await read()).plan.tasks.length, 1);
  for (const label of [
    "Старый план в этом браузере",
    "Старый план в этом браузере",
    "file",
  ]) {
    if (label === "file")
      await page.locator('input[type="file"]').setInputFiles({
        name: "planner.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({
            ...backup,
            format: "planner-backup-1",
            source: "Другой компьютер",
            tasks: [...backup.tasks, { ...tray, id: "third", title: "Проект" }],
            balance: 100000,
            inventory: ["santa"],
            minutes: { ...backup.minutes, work: 5 },
          }),
        ),
      });
    else await click(label);
    const accept = "Добавить в аккаунт «" + login + "»";
    await click(accept);
    await button(accept).waitFor({ state: "detached" });
    const result = (await read()).plan;
    assert.equal(result.tasks.length, label === "file" ? 3 : 2);
    assert.deepEqual(result.tasks[0], tray);
    assert.deepEqual(result.events, backup.events);
    assert.deepEqual(result.minutes, backup.minutes);
  }
  const wallet = await api("game", { id, zone: "UTC", type: "state" });
  assert.equal(wallet.balance, 30);
  assert.deepEqual(wallet.inventory, []);
  assert.equal(wallet.quests.find((q) => q.id === "week-tasks").progress, 1);
  await click("Отмена");
  await click("Календарь");
  await page.route("**/api/account/plan", (route) => route.abort(), {
    times: 1,
  });
  await click("Добавить задачу");
  await page.locator('input[name="title"]').fill("Повтор записи");
  await click("Сохранить");
  await page.locator(".tray-warning").waitFor();
  assert.equal((await read()).plan.tasks.length, 3);
  await click("Повторить");
  await page.locator(".tray-warning").waitFor({ state: "detached" });
  // The warning clears as soon as the retry starts. Wait for the server
  // acknowledgement before reading from a second device.
  await page.waitForFunction(
    (id) => !sessionStorage.getItem("account." + id + ".plan.pending"),
    id,
  );
  const saved = await read();
  assert.equal(saved.plan.tasks.length, 4);

  // The second device changes the very same record while our editor is open.
  await page.locator('.unplaced-task[title="Повтор записи"]').click();
  await click("Редактировать");
  await page.locator("input[name=title]").fill("Местные правки");
  saved.plan.tasks.at(-1).title = "Правки с телефона";
  await api("plan", {
    id,
    revision: saved.revision,
    zone: "UTC",
    write: crypto.randomUUID(),
    patch: { tasks: saved.plan.tasks },
  });
  await click("Сохранить");
  await page
    .locator(".tray-warning")
    .filter({ hasText: "другом устройстве" })
    .waitFor();
  assert.equal((await read()).plan.tasks.at(-1).title, "Правки с телефона");
  await click("Отменить мои изменения и загрузить актуальные");
  await page.waitForLoadState("domcontentloaded");
  await click("Календарь");
  await page.locator('.unplaced-task[title="Правки с телефона"]').waitFor();
  await click("Аккаунт");
  await click("Выйти");
  await page.getByRole("heading", { name: "Вход" }).waitFor();
  assert.equal(
    await page.evaluate(
      (id) =>
        Object.keys(sessionStorage).filter((k) =>
          k.startsWith("account." + id + "."),
        ).length,
      id,
    ),
    0,
  );
  console.log(
    "Explicit browser and file import, duplicate protection, offline retry, edit conflict and logout: PASS",
  );
} finally {
  await browser.close();
}
