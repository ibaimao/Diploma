import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { usePlannerFixture } from "./planner-session.mjs";

await mkdir("work", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const day = "2027-06-07";
const stamp = (clock) =>
  new Date(day + "T" + clock + ":00+07:00").toISOString();
const key = "account.planner-test.study-planner.";
const block = {
  id: "old-time",
  starts_at: stamp("11:00"),
  ends_at: stamp("13:00"),
};
const original = {
  id: "report",
  title: "Доклад",
  planned_date: day,
  priority: "high",
  estimated_minutes: 115,
  actual_minutes: 16.5,
  note: "Глава 5",
  category: "История",
  completed: false,
  deadline: { kind: "datetime", at: stamp("15:30") },
  schedule_blocks: [block],
};
const base = {
  ...original,
  priority: "low",
  deadline: null,
  estimated_minutes: null,
  schedule_blocks: [],
};
const initial = [
  original,
  { ...base, id: "first", title: "План", planned_start: "07:30" },
  { ...base, id: "last", title: "Чтение" },
  {
    ...base,
    id: "history",
    title: "Готово",
    completed: true,
    schedule_blocks: [
      { id: "old", starts_at: stamp("13:30"), ends_at: stamp("15:30") },
    ],
  },
];
const fixed = (start, end) => ({
  id: "lesson",
  title: "Лекция",
  date: day,
  start,
  end,
  weekly: false,
});
try {
  for (const width of [1280, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      timezoneId: "Asia/Novosibirsk",
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await usePlannerFixture(page);
    await page.clock.install({ time: new Date(day + "T09:45:01+07:00") });
    await page.goto(process.env.APP_URL ?? "http://localhost:5173");
    await page.evaluate(
      ({ key, initial }) => {
        localStorage.setItem(
          key + "tasks.v2",
          JSON.stringify({ version: 2, tasks: initial }),
        );
        localStorage.setItem(
          key + "pomodoro.minutes",
          JSON.stringify({ work: 60, short: 5, long: 15 }),
        );
      },
      { key, initial },
    );
    const setEvents = (events) =>
      page.evaluate(
        ({ key, events }) => {
          localStorage.setItem(
            key + "events.v1",
            JSON.stringify({ version: 1, events }),
          );
        },
        { key, events },
      );
    const saved = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key + "tasks.v2")).tasks,
        key,
      );
    const btn = (name, root = page) =>
      root.getByRole("button", { name, exact: true });
    const schedule = page.locator(".day-schedule");
    const editor = page.locator("dialog.task-dialog");
    const close = () => btn("Закрыть расписание дня", schedule).click();
    const openDay = () =>
      page.locator('th[data-date="' + day + '"] [data-navlink]').click();
    const drag = async () => {
      await page
        .locator(".unplaced-task")
        .dragTo(page.locator('td.fc-daygrid-day[data-date="' + day + '"]'));
      await schedule.waitFor();
    };
    const manual = async () => {
      await btn("Редактировать").click();
      await btn("Изменить дату выполнения вручную").click();
      await page.locator(".restore-placement").waitFor();
      assert.equal(await schedule.count(), 0);
    };
    const geometry = async (root) =>
      btn("Открыть: План", root).evaluate((button) => {
        const li = button.closest("li");
        const title = button.getBoundingClientRect();
        const interval = li
          .querySelector(".scheduled-interval")
          .getBoundingClientRect();
        const check = li
          .querySelector(".task-checkbox")
          .getBoundingClientRect();
        return {
          order: title.right <= interval.left && interval.right <= check.left,
          size: parseFloat(getComputedStyle(button).fontSize),
          height: li.getBoundingClientRect().height,
          check: check.width,
          color: getComputedStyle(li).backgroundColor,
        };
      });
    await page.reload();
    const daily = await geometry(page);
    assert.ok(daily.order);
    await btn("Календарь").click();
    await openDay();
    const compact = await geometry(schedule);
    assert.ok(
      compact.order &&
        compact.height > (width === 320 ? 27 : 39) &&
        compact.size > (width === 320 ? 12 : 17) &&
        (width === 320
          ? compact.height <= 40
          : compact.height < daily.height &&
            compact.check < daily.check &&
            compact.size < daily.size),
      JSON.stringify({ daily, compact }),
    );
    assert.equal(compact.color, daily.color);
    await page.screenshot({ path: "work/day-compact-" + width + ".png" });
    await btn("Открыть: Доклад", schedule).click();
    await manual();
    const restore = btn("Вернуть прежнее размещение");
    assert.equal(
      await restore.getAttribute("title"),
      "Вернуть прежнее размещение",
    );
    await btn("Месяц").click();
    await page
      .locator(".unplaced-task")
      .dragTo(page.locator('td.fc-daygrid-day[data-date="2027-06-06"]'));
    assert.equal(await schedule.count(), 0);
    assert.equal((await saved())[0].planned_date, null);
    await setEvents([fixed("11:10", "11:25")]);
    await page.reload();
    await btn("Календарь").click();
    await restore.click();
    await page.getByRole("alert").filter({ hasText: "занято" }).waitFor();
    const [pending] = await saved();
    assert.equal(pending.planned_date, null);
    assert.deepEqual(pending.previous_placement.schedule_blocks, [block]);
    await setEvents([]);
    await restore.click();
    await page.locator(".placed-task").waitFor();
    assert.deepEqual((await saved())[0], original);
    await page.locator(".placed-task").click();
    await manual();
    await drag();
    const skipTime = btn("Добавить без времени", schedule);
    await skipTime.waitFor();
    assert.equal(await schedule.locator("[name=start]").count(), 0);
    await schedule.locator(".placement-gap").last().click();
    const start = schedule.locator("[name=start]");
    assert.equal(await start.getAttribute("max"), "13:30");
    await start.fill("13:31");
    assert.ok(await btn("Разместить", schedule).isDisabled());
    await start.fill("13:30");
    assert.equal(await schedule.locator(".placement-gap").count(), 0);
    assert.ok(await btn("Разместить", schedule).isEnabled());
    // Change the calendar after selection, before confirmation.
    await setEvents([fixed("15:00", "16:00")]);
    await btn("Разместить", schedule).click();
    await schedule
      .getByRole("alert")
      .filter({ hasText: "Промежуток" })
      .waitFor();
    assert.deepEqual((await saved())[0], pending);
    await skipTime.click();
    await schedule.locator(".task-card").first().waitFor();
    assert.equal(
      await schedule
        .locator(".task-card:not(.task-card--completed) .task-title-button")
        .last()
        .textContent(),
      original.title,
    );
    const [without] = await saved();
    assert.deepEqual(without, {
      ...original,
      schedule_blocks: [],
      day_tail_order: 1,
    });
    await close();
    assert.equal(await restore.count(), 0);

    // Fully occupied day. A date without a start is still a valid choice.
    await openDay();
    await btn("Открыть: Доклад", schedule).click();
    await manual();
    await setEvents([
      fixed("00:00", "07:30"),
      { ...fixed("07:31", "23:59"), id: "day" },
    ]);
    await page.reload();
    await btn("Календарь").click();
    await drag();
    await schedule.getByText(/нет подходящих промежутков/).waitFor();
    await skipTime.click();
    assert.deepEqual((await saved())[0], without);
    await setEvents([]);
    await page.reload();
    await btn("Календарь").click();
    await openDay();
    await btn("Добавить задачу", schedule).click();
    await editor.locator("[name=title]").fill("Семинар");
    await editor
      .getByRole("switch", { name: "Добавить время выполнения" })
      .check();
    await editor.locator("[name=hours]").fill("1");
    await editor.locator("[name=minutes]").fill("55");
    await editor
      .getByRole("switch", { name: "Добавить срок выполнения" })
      .check();
    await editor.locator("[name=deadline_date]").fill(day);
    await editor.getByRole("switch", { name: "Указать точное время" }).check();
    await editor.locator("[name=deadline_time]").fill("15:30");
    const startField = editor.locator("[name=start]");
    assert.equal(await startField.getAttribute("max"), "13:30");
    await startField.fill("13:31");
    assert.ok(await startField.evaluate((el) => el.validity.rangeOverflow));
    await editor.getByRole("alert").filter({ hasText: "13:30" }).waitFor();
    await startField.fill("13:30");
    assert.equal(await editor.getByText(/13:30 – 15:30/).count(), 0);
    await editor.getByRole("switch", { name: "Подобрать время" }).check();
    await page.locator(".option-card").first().waitFor();
    for (const text of await page
      .locator("li.proposed small")
      .allTextContents()) {
      const [from, end] = text.split(" – ");
      assert.ok(from >= "09:46" && end <= "15:30", text);
    }
    await btn("Закрыть варианты размещения").click();
    await editor.getByRole("switch", { name: "Подобрать время" }).uncheck();
    await btn("Сохранить", editor).click();
    const all = await saved();
    assert.deepEqual(all[3], initial[3]);
    assert.equal(all.at(-1).schedule_blocks[0].ends_at, stamp("15:30"));
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Compact cards, placement recovery, untimed placement, live availability, 15:30 deadline and local-time search: PASS",
  );
} finally {
  await browser.close();
}
