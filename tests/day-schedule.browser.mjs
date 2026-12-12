import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { usePlannerFixture } from "./planner-session.mjs";

await mkdir("work", { recursive: true });
const day = "2026-12-12";
const prefix = "account.planner-test.study-planner.";
const long =
  "Практическое занятие по истории изобразительного искусства " +
  "и дизайну ".repeat(9);
const base = {
  id: "art",
  title: "Нарисовать",
  planned_date: day,
  planned_start: "08:09",
  estimated_minutes: null,
  actual_minutes: 0,
  category: "",
  priority: "high",
  deadline: null,
  completed: false,
  schedule_blocks: [],
};
const bookTitle = "Чтение " + "А".repeat(113);
const tasks = [
  base,
  {
    ...base,
    id: "lesson",
    title: "Занятие",
    priority: "none",
    planned_start: "13:24",
  },
  {
    ...base,
    id: "book",
    title: bookTitle,
    planned_start: undefined,
    priority: "medium",
    category: "Учёба",
    note: "Длинная заметка ".repeat(60),
    estimated_minutes: 25,
    actual_minutes: 14,
  },
];
const events = [
  {
    id: "class",
    title: long,
    date: "2026-12-05",
    start: "10:00",
    end: "11:00",
    weekly: true,
  },
  { id: "one", title: "Встреча", date: day, start: "", end: "", weekly: false },
  {
    id: "year",
    title: "Годовщина",
    date: "2025-12-12",
    start: "",
    end: "",
    weekly: false,
    yearly: true,
  },
];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [1416, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 320 ? 850 : 695 },
      timezoneId: "Asia/Novosibirsk",
      locale: "ru-RU",
    });
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await usePlannerFixture(page);
    await page.clock.install({ time: new Date(day + "T15:35:10+07:00") });
    await page.goto(process.env.APP_URL ?? "http://localhost:5173");
    await page.evaluate(
      ({ tasks, events, prefix }) => {
        localStorage.setItem(
          prefix + "tasks.v2",
          JSON.stringify({ version: 2, tasks }),
        );
        localStorage.setItem(
          prefix + "events.v1",
          JSON.stringify({ version: 1, events }),
        );
      },
      { tasks, events, prefix },
    );
    await page.reload();
    const button = (name, root = page) =>
      root.getByRole("button", { name, exact: true });
    const snapshot = (what) =>
      page.screenshot({ path: "work/" + what + "-" + width + ".png" });
    const agenda = page.locator(".day-schedule");
    const cell = (date = day) =>
      page.locator('td.fc-daygrid-day[data-date="' + date + '"]');
    const card = page.getByRole("dialog", { name: "Карточка задачи" });
    const open = () =>
      page.locator('th[data-date="' + day + '"] [data-navlink]').click();
    const close = () => button("Закрыть расписание дня").click();
    const stored = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key + "events.v1")).events,
        prefix,
      );
    const fonts = async (root) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await root.evaluate((el) =>
          [
            el,
            ...el.querySelectorAll(
              "button,input,textarea,dt,dd,h2,span,small,p",
            ),
          ].every(
            (node) =>
              getComputedStyle(node).fontFamily ===
              getComputedStyle(document.documentElement).fontFamily,
          ),
        ),
      );
    };
    await button("Открыть: Нарисовать").click();
    await fonts(card);
    await snapshot("task-reference");
    const size = await card.boundingBox();
    if (width === 1416) {
      assert.ok(
        Math.abs(size.width - 505) < 10 && Math.abs(size.height - 301) < 12,
        JSON.stringify(size),
      );
    }
    const columns = async () =>
      assert.ok(
        await card.locator("dt").evaluateAll((terms) =>
          terms.every((term) => {
            const key = term.getBoundingClientRect();
            const value = term.nextElementSibling.getBoundingClientRect();
            return (
              key.right < value.left &&
              key.y === value.y &&
              Number(getComputedStyle(term).fontWeight) >= 600
            );
          }),
        ),
      );
    await columns();
    await button("Редактировать").click();
    const editor = page.locator("dialog.task-dialog");
    await fonts(editor);
    const start = editor.locator("[name=start]");
    await start.fill("15:35");
    assert.equal(await start.getAttribute("min"), "15:36");
    assert.ok(await start.evaluate((el) => el.validity.rangeUnderflow));
    await button("Сохранить", editor).click();
    await editor.getByRole("alert").filter({ hasText: "прошло" }).waitFor();
    await start.fill("08:09");
    await editor.locator("[name=category]").fill("Творчество");
    await button("Сохранить", editor).click();
    await button("Открыть: " + bookTitle).click();
    await columns();
    if (width === 320) await page.setViewportSize({ width, height: 640 });
    const body = card.locator(".task-details-body");
    assert.ok(
      await body.evaluate(
        (el) =>
          el.scrollHeight > el.clientHeight &&
          el.clientHeight > 120 &&
          el.scrollWidth <= el.clientWidth &&
          el.querySelector("dl").clientHeight > 0,
      ),
    );
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await snapshot("task-note");
    assert.ok(await button("Выполнить задачу", card).isVisible());
    await button("Закрыть карточку").click();
    if (width === 320) await page.setViewportSize({ width, height: 850 });
    await button("Календарь").click();
    const title = cell()
      .locator(".fc-event-title")
      .filter({ hasText: "Практическое" });
    await title.waitFor();
    assert.ok(
      await title.evaluate(
        (el) =>
          getComputedStyle(el).webkitLineClamp === "2" &&
          el.scrollHeight > el.clientHeight,
      ),
    );
    await open();
    await fonts(agenda);
    await snapshot("schedule");
    const lesson = agenda
      .locator(".schedule-event")
      .filter({ hasText: "Практическое" });
    assert.equal(
      await lesson.locator(".task-timing").innerText(),
      "10:00 – 11:00",
    );
    assert.equal(await lesson.locator(".task-checkbox").count(), 0);
    const style = (el) =>
      el.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return [rect.width, rect.height, getComputedStyle(node).borderRadius];
      });
    assert.deepEqual(
      await style(lesson),
      await style(agenda.locator(".task-card").first()),
    );
    assert.ok(
      await lesson.evaluate((el) => {
        const text = el.firstElementChild,
          time = el.lastElementChild;
        return (
          text.getBoundingClientRect().right <=
            time.getBoundingClientRect().left &&
          text.scrollHeight > text.clientHeight &&
          getComputedStyle(text).textOverflow === "ellipsis" &&
          time.scrollWidth <= time.clientWidth
        );
      }),
    );
    const names = () => agenda.locator(".task-title-button").allTextContents();
    assert.deepEqual(await names(), ["Нарисовать", "Занятие", bookTitle]);
    await button("Выполнено: Нарисовать", agenda).click();
    assert.deepEqual(await names(), ["Занятие", bookTitle, "Нарисовать"]);
    await close();
    await cell().locator(".calendar-completed").waitFor();
    assert.equal(
      await cell().locator(".fc-event-title").last().innerText(),
      "Нарисовать",
    );
    await button("Месяц").click();
    assert.equal(
      await cell().locator(".fc-event-title").last().innerText(),
      "Нарисовать",
    );
    assert.ok(
      await title.evaluate(
        (el) =>
          getComputedStyle(el).whiteSpace === "nowrap" &&
          el.scrollWidth > el.clientWidth,
      ),
    );
    await cell().locator(".fc-daygrid-day-number").click();
    await button("Выполнено: Нарисовать", agenda).click();
    assert.deepEqual(await names(), ["Нарисовать", "Занятие", bookTitle]);
    const confirm = page.getByRole("dialog", { name: "Удалить событие?" });
    const ask = async () => {
      await button("Удалить событие").click();
      await confirm.waitFor();
      await fonts(confirm);
    };
    await button("Встреча", agenda).click();
    await ask();
    await button("Отмена", confirm).click();
    assert.deepEqual(await stored(), events);
    await ask();
    await button("Удалить", confirm).click();
    assert.equal((await stored()).length, 2);
    await button("Годовщина", agenda).click();
    await ask();
    await snapshot("delete-repeat");
    await page.keyboard.press("Escape");
    await confirm.waitFor({ state: "detached" });
    await ask();
    await button("Удалить только это событие", confirm).click();
    assert.deepEqual(
      (await stored()).find((e) => e.id === "year").excludedDates,
      [day],
    );
    assert.equal(await button("Годовщина", agenda).count(), 0);
    await close();
    // Open a later repetition directly from the grid, not the series start.
    await title.click();
    await ask();
    await button("Удалить только это событие", confirm).click();
    await page.reload();
    await button("Календарь").click();
    await button("Месяц").click();
    await cell("2026-12-05")
      .getByText(/Практическое/)
      .waitFor();
    assert.equal(await title.count(), 0);
    const next = cell("2026-12-19").getByText(/Практическое/);
    await next.click();
    await button("Сохранить", editor).click();
    assert.equal(await title.count(), 0);
    await next.click();
    await ask();
    await button("Удалить все повторения", confirm).click();
    assert.deepEqual(
      (await stored()).map((e) => e.id),
      ["year"],
    );
    assert.equal(
      await page
        .locator(".fc-event-title")
        .filter({ hasText: "Практическое" })
        .count(),
      0,
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Task detail layout, local time, completion order, event geometry and deletion at 1416/320px: PASS",
  );
} finally {
  await browser.close();
}
