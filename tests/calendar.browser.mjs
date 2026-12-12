import { usePlannerFixture } from "./planner-session.mjs";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("work", { recursive: true });
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  timezoneId: "Asia/Novosibirsk",
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await usePlannerFixture(page);
await page.clock.install({ time: new Date("2027-06-07T08:15:05+07:00") });
await page.goto(process.env.APP_URL ?? "http://localhost:5173");
await page.getByRole("button", { name: "Календарь", exact: true }).click();
await page
  .getByRole("button", { name: "Добавить задачу", exact: true })
  .click();
for (const width of [320, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const choices = await page
    .locator(".planning-method label")
    .evaluateAll((labels) =>
      labels.map((label) => {
        const input = label.querySelector("input").getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(label.lastChild);
        const text = range.getBoundingClientRect();
        if (
          input.right > text.left ||
          Math.abs(input.y + input.height / 2 - text.y - text.height / 2) > 2
        )
          throw new Error("Planning option is not vertically aligned");
        return { x: input.x, y: input.y, bottom: input.bottom, textX: text.x };
      }),
    );
  assert.equal(choices.length, 2);
  assert(
    choices[1].y >= choices[0].bottom &&
      choices[1].x === choices[0].x &&
      choices[1].textX === choices[0].textX,
  );
}
await page.locator("[name=title]").fill("Проверка размещения");
await page
  .getByRole("switch", { name: "Добавить время выполнения", exact: true })
  .check();
await page.locator("[name=hours]").fill("2");
await page.getByRole("button", { name: "Сохранить", exact: true }).click();
assert.equal(await page.locator("dialog").count(), 0);
assert.equal(await page.locator(".placement-banner").count(), 0);
const unplaced = page.locator(".unplaced-task");
await unplaced.waitFor();
await page.getByRole("button", { name: "Месяц", exact: true }).click();
const day = await page.evaluate(() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
});
const cell = page.locator(`td.fc-daygrid-day[data-date="${day}"]`);
await unplaced.dragTo(cell);
const schedule = page.getByRole("dialog", { name: "Расписание дня" });
const confirm = schedule.getByRole("button", {
  name: "Разместить",
  exact: true,
});
await schedule.waitFor({ timeout: 5000 });
assert.equal(await confirm.isDisabled(), true);
const emptyStart = schedule.getByLabel("Время начала");
assert.equal(await emptyStart.inputValue(), "");
assert.equal(await emptyStart.getAttribute("min"), "08:16");
assert.equal(await emptyStart.getAttribute("max"), "21:30");
assert.equal(await schedule.locator(".placement-gap").count(), 0);
await schedule.getByRole("button", { name: "Отменить" }).click();
await schedule.waitFor({ state: "detached" });
await unplaced.dragTo(cell);
await schedule.getByLabel("Время начала").fill("10:00");
await confirm.click();
await unplaced.waitFor({ state: "detached" });
let tasks = await page.evaluate(
  () => JSON.parse(localStorage.getItem("account.planner-test.study-planner.tasks.v2")).tasks,
);
assert.equal(tasks[0].schedule_blocks.length, 1);
assert.equal(
  Date.parse(tasks[0].schedule_blocks[0].ends_at) -
    Date.parse(tasks[0].schedule_blocks[0].starts_at),
  150 * 60000,
);
assert.equal(tasks[0].planned_date, day);
await schedule.getByText("10:00 – 12:30", { exact: true }).waitFor();
const completeInDay = schedule.getByRole("button", {
  name: "Выполнено: Проверка размещения",
});
await completeInDay.click();
assert.equal(await completeInDay.getAttribute("aria-pressed"), "true");
await schedule.getByRole("button", { name: "Добавить задачу" }).click();
await page.locator("[name=title]").fill("Задача без времени");
await page.getByRole("button", { name: "Сохранить", exact: true }).click();
await schedule
  .getByRole("button", { name: "Выполнено: Задача без времени" })
  .click();
await schedule.getByRole("button", { name: "Добавить задачу" }).click();
await page.locator("[name=title]").fill("Задача со временем");
await page.getByRole("switch", { name: "Добавить время выполнения" }).check();
await page.locator("[name=minutes]").fill("20");
const editor = page.locator("dialog.task-dialog");
// The previous task is complete. Its old time is free, even on save.
await editor.getByLabel("Время начала").fill("10:30");
assert.equal(await editor.getByText("10:30 – 10:50").count(), 0);
await editor.getByRole("button", { name: "Сохранить" }).click();
await schedule.getByText("10:30 – 10:50", { exact: true }).waitFor();
await schedule.getByText("10:00 – 12:30", { exact: true }).waitFor();
await schedule
  .getByRole("button", { name: "Выполнено: Задача со временем" })
  .click();
await schedule.getByRole("button", { name: "Закрыть расписание дня" }).click();
await page.getByRole("button", { name: "Задачи на день", exact: true }).click();
await page.getByText("Ура! Все задачи выполнены!", { exact: true }).waitFor();
await page.reload();
await page.getByRole("button", { name: "Календарь", exact: true }).click();
await page.locator(".fc-event").first().waitFor();
await page.screenshot({ path: "work/calendar-desktop.png" });
await page.getByRole("button", { name: "Задачи на день", exact: true }).click();
assert.equal(
  await page
    .getByRole("button", { name: "Выполнено: Проверка размещения" })
    .getAttribute("aria-pressed"),
  "true",
);
await page.getByRole("button", { name: "Календарь", exact: true }).click();
assert.equal(await page.locator(".calendar-completed").count(), 3);
await page
  .getByRole("button", { name: "Добавить событие", exact: true })
  .click();
await page.locator("[name=title]").fill("Лекция");
await page.locator("[name=start]").fill("14:00");
await page.locator("[name=end]").fill("15:00");
await page.locator("[name=weekly]").check();
await page.getByRole("button", { name: "Сохранить", exact: true }).click();
await page.getByRole("button", { name: "Месяц", exact: true }).click();
await page.getByRole("button", { name: "Добавить событие" }).click();
await page.locator('[name="title"]').fill("Годовщина");
const annualDate = day.slice(0, 8) + "15";
await page.locator('[name="date"]').fill(annualDate);
await page.getByLabel("Повторять ежегодно").check();
await page.getByRole("button", { name: "Сохранить", exact: true }).click();
const anniversary = page.locator(".fc-event").filter({ hasText: "Годовщина" });
await anniversary.waitFor();
const originalDay = await anniversary
  .locator("xpath=ancestor::td[@data-date][1]")
  .getAttribute("data-date");
assert.equal(originalDay, annualDate);
// Read the saved series again before navigating to its next anniversary.
await page.reload();
await page.getByRole("button", { name: "Календарь", exact: true }).click();
await page.getByRole("button", { name: "Месяц", exact: true }).click();
for (let month = 0; month < 12; month++)
  await page.getByRole("button", { name: "Следующий период" }).click();
const nextDay = Number(annualDate.slice(0, 4)) + 1 + annualDate.slice(4);
const nextCell = page.locator(`.fc-daygrid-day[data-date="${nextDay}"]`);
await nextCell.getByText("Годовщина", { exact: true }).waitFor();
await nextCell.locator(".fc-daygrid-day-number").click();
await schedule
  .getByRole("button", { name: "Годовщина", exact: true })
  .waitFor();
await schedule.getByRole("button", { name: "Закрыть расписание дня" }).click();
await page.getByRole("button", { name: "Сегодня", exact: true }).click();
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await page.screenshot({ path: "work/calendar-mobile.png" });
console.log(
  await page
    .locator(".fc")
    .evaluate((e) => ({ width: e.clientWidth, scroll: e.scrollWidth })),
);
for (const width of [320, 390, 760, 1118, 1440]) {
  await page.setViewportSize({ width, height: 844 });
  await page.getByRole("button", { name: "Календарь", exact: true }).click();
  for (const mode of ["Месяц", "Неделя"]) {
    await page.getByRole("button", { name: mode, exact: true }).click();
    const cell = page.locator(`.fc-daygrid-day[data-date="${day}"]`);
    const trigger =
      mode === "Неделя"
        ? page.locator(`th[data-date="${day}"] [data-navlink]`)
        : cell.locator(".fc-daygrid-day-number");
    await trigger.scrollIntoViewIfNeeded();
    const layout = () =>
      page.locator(".calendar-paper").evaluate((e) => {
        const box = e.querySelector(".fc").getBoundingClientRect();
        return [e.scrollTop, box.x, box.y, box.width, box.height];
      });
    const before = await layout();
    if (mode === "Неделя") {
      assert.equal(await page.locator("th.fc-col-header-cell").count(), 7);
      await page.locator(`th[data-date="${day}"] [data-navlink]`).click();
    } else {
      await cell.locator(".fc-daygrid-day-number").click();
    }
    await schedule.waitFor();
    assert.deepEqual(await layout(), before);
    assert(
      await schedule.evaluate((e) => {
        const { x, y, width, height } = e.getBoundingClientRect();
        return [0.25, 0.5, 0.75].every((fraction) =>
          e.contains(
            document.elementFromPoint(x + width / 2, y + height * fraction),
          ),
        );
      }),
    );
    assert.equal(await completeInDay.getAttribute("aria-pressed"), "true");
    const panel = await schedule.boundingBox();
    const frame = await page.locator(".calendar-frame").boundingBox();
    assert(
      panel.x >= frame.x &&
        panel.y > frame.y &&
        panel.x + panel.width <= frame.x + frame.width + 1,
    );
    await schedule
      .getByRole("button", { name: "Закрыть расписание дня" })
      .click();
    assert.deepEqual(await layout(), before);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
  let position;
  let referenceInset;
  for (const tab of [
    "Задачи на день",
    "Календарь",
    "Таймер Pomodoro",
    "Задания за монетки",
    "Магазин предметов",
  ]) {
    await page
      .getByRole("navigation")
      .getByRole("button", { name: tab, exact: true })
      .click();
    const header = page.locator(".tasks-header h1");
    const box = await header.boundingBox();
    const inset = await header.evaluate(e => e.querySelector("span").getBoundingClientRect().left - e.getBoundingClientRect().left);
    referenceInset ??= inset;
    assert(Math.abs(inset - referenceInset) < 1);
    const center = box.y + box.height / 2;
    if (position) {
      assert(
        Math.abs(box.x - position.x) < 1 &&
          Math.abs(center - position.center) < 1,
      );
    }
    position = { x: box.x, center };
    assert(await header.evaluate((e) => e.scrollWidth <= e.clientWidth));
    assert.equal(
      await page
        .locator('nav [aria-current="page"]')
        .evaluate((e) => getComputedStyle(e).backgroundColor),
      "rgb(255, 232, 174)",
    );
  }
}
await page.evaluate(() => {
  const key = "account.planner-test.study-planner.tasks.v2";
  const data = JSON.parse(localStorage.getItem(key));
  const task = data.tasks[0];
  for (let i = 0; i < 80; i++) {
    data.tasks.push({
      ...task,
      id: "scroll-" + i,
      title: "Карточка " + i,
      schedule_blocks: [],
    });
  }
  localStorage.setItem(key, JSON.stringify(data));
});
await page.reload();
for (const width of [320, 1440]) {
  await page.setViewportSize({ width, height: 740 });
  for (const tab of ["Задачи на день", "Календарь"]) {
    await page
      .getByRole("navigation")
      .getByRole("button", { name: tab, exact: true })
      .click();
    const surface = page.locator(".tasks-paper");
    assert(
      await surface.evaluate((e) => {
        const area = e.getBoundingClientRect();
        const bounds = e.parentElement.getBoundingClientRect();
        e.scrollTop = e.scrollHeight;
        return (
          area.top > bounds.top &&
          area.bottom < bounds.bottom &&
          e.scrollTop > 0 &&
          e.scrollWidth <= e.clientWidth + 1
        );
      }),
      `${tab} should scroll inside the panel at ${width}px`,
    );
  }
}
assert.deepEqual(errors, []);
console.log(
  "Chromium: desktop/mobile, month→day→manual placement, reload, completion sync, weekly event, page overflow: PASS",
);
await browser.close();
