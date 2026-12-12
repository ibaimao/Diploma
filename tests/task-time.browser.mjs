import { usePlannerFixture } from "./planner-session.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1272, height: 619 },
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.install({ time: new Date("2026-12-08T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-08T10:00:01Z"));
  await usePlannerFixture(page);
  await page.goto(process.env.APP_URL ?? "http://localhost:5173");
  const day = "2026-12-08";
  const task = (id, extra = {}) => ({
    id,
    title: id,
    planned_date: day,
    deadline: null,
    actual_minutes: 0,
    estimated_minutes: null,
    category: "",
    priority: "none",
    completed: false,
    schedule_blocks: [],
    ...extra,
  });
  const block = (hour) => [
    {
      id: hour,
      starts_at: day + "T" + hour + ":00:00Z",
      ends_at: day + "T" + hour + ":30:00Z",
    },
  ];
  const items = [
    task("Низкий", { priority: "low" }),
    task("Позднее", { schedule_blocks: block("16") }),
    task("Без оценки"),
    task("Высокий", { priority: "high", estimated_minutes: 1 }),
    task("Первым", { schedule_blocks: block("08") }),
    task("Без даты", { planned_date: null, priority: "medium" }),
    task("Ровно", { actual_minutes: 10, estimated_minutes: 10 }),
    task("Плюс 20%", { actual_minutes: 12, estimated_minutes: 10 }),
    task("Больше 20%", { actual_minutes: 12 + 1 / 60, estimated_minutes: 10 }),
  ];
  await page.evaluate((items) => {
    localStorage.setItem(
      "account.planner-test.study-planner.tasks.v2",
      JSON.stringify({ version: 2, tasks: items }),
    );
    localStorage.setItem(
      "account.planner-test.study-planner.pomodoro.minutes",
      JSON.stringify({ work: 1, short: 1, long: 2 }),
    );
  }, items);
  await page.reload();
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const card = page.getByRole("dialog", { name: "Карточка задачи" });
  const open = (name) => btn("Открыть: " + name).click();
  const close = () => btn("Закрыть карточку").click();
  const getTask = (id) =>
    page.evaluate(
      (id) =>
        JSON.parse(
          localStorage.getItem("account.planner-test.study-planner.tasks.v2"),
        ).tasks.find((t) => t.id === id),
      id,
    );
  const skip = (ms) => page.clock.fastForward(ms);
  const tick = async (id, count, complete = false) => {
    const t = await getTask(id);
    assert.equal(Math.round(t.actual_minutes * 60000), count);
    assert.equal(t.completed, complete);
  };
  await btn("Открыть: Первым").waitFor();
  const daily = [
    "Первым",
    "Позднее",
    "Высокий",
    "Без даты",
    "Низкий",
    "Без оценки",
    "Ровно",
    "Плюс 20%",
    "Больше 20%",
  ];
  assert.deepEqual(
    await page.locator(".task-title-button").allTextContents(),
    daily,
  );
  await btn("Календарь").click();
  for (const mode of ["Неделя", "Месяц"]) {
    await btn(mode).click();
    assert.deepEqual(
      await page
        .locator(`.fc-daygrid-day[data-date="${day}"] .fc-event-title`)
        .allTextContents(),
      daily.filter((v) => v !== "Без даты"),
    );
  }
  await btn("Задачи на день").click();
  for (const [name, tone] of [
    ["Ровно", "within"],
    ["Плюс 20%", "over"],
    ["Больше 20%", "late"],
  ]) {
    await open(name);
    const planned = await card
      .getByText("Запланировано", { exact: true })
      .boundingBox();
    const spent = await card
      .getByText("Затрачено", { exact: true })
      .boundingBox();
    assert.equal(planned.x, spent.x);
    assert(planned.y + planned.height <= spent.y);
    assert.equal(
      await card
        .locator("dt")
        .filter({ hasText: "Затрачено" })
        .locator("+ dd")
        .getAttribute("class"),
      "elapsed-" + tone,
    );
    await close();
  }
  await open("Первым");
  assert.equal(
    await card.getByText(/Затрачено|Запланировано|Планировалось/).count(),
    0,
  );
  await btn("Выполнить задачу").click();
  await open("Первым");
  assert.equal(
    await card.getByText(/Затрачено|Запланировано|Планировалось/).count(),
    0,
  );
  await close();
  await open("Высокий");
  await card.getByText("Запланировано", { exact: true }).waitFor();
  await btn("Выполнить задачу").click();
  await open("Высокий");
  await card.getByText("Планировалось", { exact: true }).waitFor();
  assert.equal(await card.getByText("Затрачено", { exact: true }).count(), 0);
  await btn("Вернуть в работу").click();
  await open("Высокий");
  await btn("Начать работу").click();
  await skip(15000);
  await btn("Пауза").click();
  await skip(45000);
  await tick("Высокий", 15000);
  await btn("Старт").click();
  await skip(45000);
  await tick("Высокий", 60000);
  assert.equal(
    await page.getByText("Задача завершена?", { exact: true }).count(),
    0,
  );
  await skip(60000);
  await tick("Высокий", 120000);
  // Receive the question even when another section is open.
  await btn("Задачи на день").click();
  await skip(60000);
  await btn("Ещё нет").waitFor();
  await skip(90000);
  await tick("Высокий", 180000);
  await btn("Ещё нет").click();
  await skip(120000);
  await btn("Да").click();
  await tick("Высокий", 300000, true);
  await open("Высокий");
  await card.getByText("Планировалось", { exact: true }).waitFor();
  await card.getByText("Затрачено", { exact: true }).waitFor();
  assert.equal(
    await card.getByText("Запланировано", { exact: true }).count(),
    0,
  );
  await close();

  // A delayed callback spans all four rounds, three short breaks and half a long break.
  await open("Без оценки");
  await btn("Начать работу").click();
  await skip(8 * 60000);
  await page.getByText("Длинный перерыв", { exact: true }).waitFor();
  await skip(60000);
  await skip(23500);
  await btn("Календарь").click();
  await page.locator(`th[data-date="${day}"] [data-navlink]`).click();
  await btn("Выполнено: Без оценки").click();
  await tick("Без оценки", 9 * 60000 + 23500, true);
  await skip(60000);
  await btn("Таймер Pomodoro").click();
  await btn("Старт").waitFor();
  await btn("Задачи на день").click();
  await open("Без оценки");
  await card.getByText("9 мин 23 с").waitFor();
  await card.getByText("Затрачено", { exact: true }).waitFor();
  assert.equal(await card.getByText("Планировалось").count(), 0);
  assert.equal(await card.getByText("Приоритет").count(), 0);
  assert.equal(await card.getByText("9 мин 23 с").getAttribute("class"), null);
  await close();
  await page.reload();
  await tick("Без оценки", 563500, true);
  // Switching the assigned task during a round must split, rather than duplicate, time.
  await open("Ровно");
  await btn("Начать работу").click();
  await skip(10000);
  await btn("Выбрать задачу: Ровно").click();
  await btn("Низкий").click();
  await skip(5000);
  await btn("Сброс").click();
  await tick("Ровно", 610000);
  await tick("Низкий", 5000);
  // Detaching preserves elapsed time and the independent timer keeps running.
  await btn("Старт").click();
  await skip(8000);
  await btn("Отвязать задачу").click();
  await tick("Низкий", 13000);
  await btn("Пауза").waitFor();
  await btn("Выбрать задачу").waitFor();
  await skip(60000);
  await btn("Пауза").click();
  await tick("Низкий", 13000);
  await btn("Сброс").click();
  await btn("Выбрать задачу").click();
  await btn("Низкий").click();
  // Completing in another tab stops the original timer at the confirmation timestamp.
  await btn("Старт").click();
  await skip(12000);
  const other = await context.newPage();
  const completionTime = await page.evaluate(() => Date.now());
  await other.clock.install({ time: new Date(completionTime - 1000) });
  await other.clock.pauseAt(new Date(completionTime));
  await other.goto(process.env.APP_URL ?? "http://localhost:5173");
  await other
    .getByRole("button", { name: "Выполнено: Низкий", exact: true })
    .click();
  await btn("Старт").waitFor();
  const external = await getTask("Низкий");
  assert.equal(external.completed, true);
  assert.equal(Math.round(external.actual_minutes * 60000), 25000);
  await other.close();
  assert.deepEqual(errors, []);
  console.log(
    "Task timing, prompts, early completion, time colors and daily/weekly/monthly ordering: PASS",
  );
} finally {
  await browser.close();
}
