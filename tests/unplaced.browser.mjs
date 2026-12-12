import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { usePlannerFixture } from "./planner-session.mjs";

await mkdir("work", { recursive: true });
const tasksKey = "account.planner-test.study-planner.tasks.v2";
const eventsKey = "account.planner-test.study-planner.events.v1";
const day = "2027-06-07";
const long =
  "Подготовить большой доклад по истории искусства " + "А".repeat(65);
const tasks = Array.from({ length: 12 }, (_, index) => ({
  id: String(index),
  title: index === 0 || index === 2 ? long + index : "Задача " + index,
  priority: ["high", "medium", "low", "none"][index % 4],
  planned_date: null,
  estimated_minutes: index === 1 ? 75 : index === 2 ? 20 : null,
  category: "",
  actual_minutes: 0,
  completed: false,
  deadline:
    index === 1 || index === 2
      ? { kind: "datetime", at: day + "T14:00:00.000Z" }
      : null,
  schedule_blocks: [],
}));
tasks.push(
  { ...tasks[3], id: "untimed", title: "Конспект", planned_date: day },
  {
    ...tasks[3],
    id: "timed",
    title: "Тест",
    planned_date: day,
    planned_start: "11:00",
  },
);
const events = [
  {
    id: "class",
    title: "Лекция",
    date: "2027-05-31",
    weekly: true,
    start: "08:00",
    end: "09:30",
  },
  {
    id: "holiday",
    title: "Праздник",
    date: day,
    weekly: false,
    start: "",
    end: "",
  },
];

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [1338, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      timezoneId: "UTC",
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.install({ time: new Date(day + "T06:00:00Z") });
    await usePlannerFixture(page);
    await page.goto(process.env.APP_URL ?? "http://localhost:5173");
    await page.evaluate(
      ({ tasksKey, eventsKey, tasks, events }) => {
        localStorage.setItem(tasksKey, JSON.stringify({ version: 2, tasks }));
        localStorage.setItem(eventsKey, JSON.stringify({ version: 1, events }));
      },
      { tasksKey, eventsKey, tasks, events },
    );
    await page.reload();
    const button = (name, root = page) =>
      root.getByRole("button", { name, exact: true });
    const saved = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).tasks,
        tasksKey,
      );
    await button("Календарь").click();
    const grid = page.locator(".unplaced-grid");
    const chip = (id) => grid.locator('[data-task-id="' + id + '"]');
    const target = page.locator('td.fc-daygrid-day[data-date="' + day + '"]');
    // Drop near the top of the day even when its centre lies below the viewport.
    const dragToDay = async (id) => {
      await chip(id).hover();
      const rect = await target.boundingBox();
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + 16, {
        steps: 12,
      });
      await page.mouse.up();
    };
    const schedule = page.getByRole("dialog", { name: "Расписание дня" });
    const close = button("Закрыть расписание дня", schedule);
    const measure = () =>
      grid.evaluate((el) => {
        const buttons = [...el.querySelectorAll(".unplaced-task")];
        const boxes = buttons.map((button) => button.getBoundingClientRect());
        const rect = el.getBoundingClientRect();
        return {
          count: buttons.length,
          scroll: el.scrollHeight > el.clientHeight,
          fits:
            el.scrollWidth === el.clientWidth &&
            boxes[11].bottom <= rect.bottom + 1 &&
            (!boxes[12] || boxes[12].top >= rect.bottom),
          same: boxes.every(
            (box, i) =>
              Math.abs(box.width - boxes[0].width) < 1 &&
              box.height === boxes[0].height &&
              box.x === boxes[i % 3].x &&
              box.y === boxes[i - (i % 3)].y,
          ),
          ellipsis:
            buttons[0].scrollWidth > buttons[0].clientWidth &&
            getComputedStyle(buttons[0]).textOverflow === "ellipsis",
          colors: new Set(
            buttons.map((b) => getComputedStyle(b).backgroundColor),
          ).size,
        };
      });
    assert.equal((await measure()).scroll, false);
    await button("Добавить задачу").click();
    await page.locator('[name="title"]').fill("Тринадцатая задача");
    await button("Сохранить").click();
    await button("Тринадцатая задача", grid).waitFor();
    assert.equal(await page.locator(".placement-banner").count(), 0);
    assert.ok(await grid.evaluate((el) => el.scrollTop > 0));
    await chip(0).scrollIntoViewIfNeeded();
    assert.deepEqual(await measure(), {
      count: 13,
      scroll: true,
      fits: true,
      same: true,
      ellipsis: true,
      colors: 4,
    });
    await page.screenshot({ path: "work/unplaced-" + width + ".png" });
    await dragToDay(0);
    await schedule.waitFor();
    assert.equal((await saved())[0].planned_date, day);
    assert.deepEqual((await saved())[0].schedule_blocks, []);
    assert.equal(
      await schedule.locator(".task-title-button").last().textContent(),
      long + "0",
    );
    await close.click();
    assert.equal((await measure()).scroll, false);

    await dragToDay(1);
    const start = schedule.getByLabel("Время начала");
    const free = schedule.locator(".placement-gap");
    await free.first().waitFor();
    assert.equal(await start.count(), 0);
    assert.deepEqual(await free.locator("span:last-child").allTextContents(), [
      "06:01 – 08:00",
      "09:30 – 11:00",
      "11:01 – 14:00",
    ]);
    const ghost = schedule.locator(".moving-task");
    const intro = schedule.locator(".placement-intro");
    await intro.hover({ position: { x: 6, y: 5 } });
    const one = await ghost.boundingBox();
    await intro.hover({ position: { x: 52, y: 5 } });
    assert.ok((await ghost.boundingBox()).x > one.x);
    await free.nth(1).hover();
    assert.ok(await ghost.isHidden());
    assert.ok(await free.nth(1).getByText("Задача 1").isVisible());
    await page.screenshot({ path: "work/drop-hover-" + width + ".png" });
    await free.nth(1).click();
    assert.equal(await start.getAttribute("min"), "09:30");
    assert.equal(await start.getAttribute("max"), "09:35");
    await start.fill("09:36");
    assert.ok(await button("Разместить", schedule).isDisabled());
    await start.fill("09:35");
    assert.equal(await free.count(), 0);
    assert.ok(await button("Разместить", schedule).isEnabled());
    await button("Выбрать другой промежуток", schedule).click();
    await free.last().click();
    assert.equal(await start.getAttribute("min"), "11:01");
    assert.equal(await start.getAttribute("max"), "12:35");
    await start.fill("13:00");
    assert.ok(await button("Разместить", schedule).isDisabled());
    await close.click();
    assert.deepEqual((await saved())[1], tasks[1]);
    await dragToDay(1);
    await free.first().click();
    assert.equal(await start.getAttribute("max"), "06:35");
    await start.fill("05:55");
    assert.ok(await button("Разместить", schedule).isDisabled());
    await start.fill("06:01");
    assert.ok(await button("Разместить", schedule).isEnabled());
    await page.clock.fastForward(60000);
    assert.equal(await start.getAttribute("min"), "06:02");
    assert.equal(await start.inputValue(), "06:01");
    assert.ok(await button("Разместить", schedule).isDisabled());
    assert.ok(
      await schedule
        .locator(".add-untimed")
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 16),
    );
    await start.fill("06:15");
    await page.screenshot({ path: "work/drop-time-" + width + ".png" });
    await button("Разместить", schedule).click();
    await schedule.getByText("06:15 – 07:40").waitFor();
    await close.click();
    assert.equal(await chip(1).count(), 0);

    await chip(2).click();
    await button("Редактировать").click();
    await page.getByLabel("Помочь подобрать время").check();
    await button("Сохранить").click();
    const options = page.locator(".option-card");
    await options.first().waitFor();
    assert.equal(await options.getByText("Без времени").count(), 0);
    assert.equal(
      await options.first().locator("li.proposed span").textContent(),
      long + "2",
    );
    assert.ok(
      await options.evaluateAll((cards) =>
        cards.every((card) => {
          const rows = [...card.querySelectorAll("li")];
          return rows.every((row) => {
            const title = row.querySelector("span");
            const box = title.getBoundingClientRect();
            const line = parseFloat(getComputedStyle(title).lineHeight);
            const time = row.querySelector("small");
            if (
              box.height > 2 * line ||
              (title.textContent === "Тест" && box.height > line)
            )
              return false;
            if (
              row.classList.contains("proposed") &&
              !(box.height === 2 * line && title.scrollHeight > box.height)
            )
              return false;
            if (!time) return true;
            const clock = time.getBoundingClientRect();
            return (
              clock.left >= box.right &&
              clock.right <= row.getBoundingClientRect().right &&
              clock.bottom === box.bottom &&
              clock.height === line
            );
          });
        }),
      ),
    );
    const styles = await options.locator("small").evaluateAll((nodes) =>
      nodes.map((el) => {
        const css = getComputedStyle(el);
        return [
          css.fontFamily,
          css.fontSize,
          css.fontStyle,
          css.fontWeight,
        ].join("|");
      }),
    );
    assert.equal(new Set(styles).size, 1);
    await page.screenshot({ path: "work/unplaced-options-" + width + ".png" });
    await button("Разместить", options.first()).click();
    await page.locator(".placed-task").waitFor();
    const after = await saved();
    assert.equal(after.length, tasks.length + 1);
    assert.equal(after[2].title, long + "2");
    assert.equal(after[2].planned_date, day);
    assert.equal(after[2].schedule_blocks.length, 1);
    if (width === 320) {
      await button("Месяц").click();
      const month = page.locator(".calendar-paper");
      await month.evaluate((el) => (el.scrollTop = 0));
      const bottom = page.locator('td.fc-daygrid-day[data-date="2027-06-29"]');
      const paper = await month.boundingBox();
      const edge = paper.y + paper.height - 5;
      assert.ok((await bottom.boundingBox()).y > edge);
      await chip(3).hover();
      await page.mouse.down();
      await page.mouse.move(paper.x + paper.width / 2, edge, { steps: 10 });
      await page.waitForFunction(() => {
        const el = document.querySelector(".calendar-paper");
        return el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      });
      const rect = await bottom.boundingBox();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + 14, { steps: 5 });
      await page.mouse.up();
      await schedule.waitFor();
      assert.equal((await saved())[3].planned_date, "2027-06-29");
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Unplaced grid, weekly drops, conflicts, assisted editing and agenda rows: PASS",
  );
} finally {
  await browser.close();
}
