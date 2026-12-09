import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
});
try {
  for (const width of [1272, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 700 },
      timezoneId: "UTC",
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date("2026-12-08T10:00:00Z") });
    await page.goto(process.env.APP_URL ?? "http://localhost:5173");
    const button = (name) => page.getByRole("button", { name, exact: true });
    async function checkPill(name, color) {
      const style = await button(name).evaluate((el) => {
        const css = getComputedStyle(el);
        return [
          css.backgroundColor,
          css.borderRadius,
          el.getBoundingClientRect().right <= innerWidth,
        ];
      });
      assert.deepEqual(style, [color, "999px", true]);
    }
    const green = "rgb(180, 196, 161)",
      blue = "rgb(206, 224, 245)",
      yellow = "rgb(244, 213, 158)";
    const input = (name) => page.locator(`[name="${name}"]`);
    const card = page.getByRole("dialog", { name: "Карточка задачи" });
    const settings = () => button("Настройки Pomodoro").click();
    const openTask = (title) => button(`Открыть: ${title}`).click();
    const savedTasks = () =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("study-planner.tasks.v2")).tasks,
      );
    const paste = async (field, text) => {
      await page.evaluate(
        (value) => navigator.clipboard.writeText(value),
        text,
      );
      await field.focus();
      await field.press("Control+a");
      await field.press("Control+v");
    };

    await button("Таймер Pomodoro").click();
    assert(
      await button("Старт").evaluate(
        (el) =>
          getComputedStyle(el.querySelector("svg")).fill ===
          getComputedStyle(el).color,
      ),
    );
    await settings();
    await checkPill("Сбросить настройки", blue);
    await checkPill("Сохранить", green);
    for (const [phase, max] of [
      ["work", 60],
      ["short", 60],
      ["long", 90],
    ]) {
      await paste(input(phase), String(max + 1));
      await button("Сохранить").click();
      assert(await input(phase).evaluate((el) => el.validity.rangeOverflow));
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("study-planner.pomodoro.minutes"),
        ),
        null,
      );
      await input(phase).fill(String(max));
    }
    await button("Сохранить").click();
    const durations = () =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("study-planner.pomodoro.minutes")),
      );
    assert.deepEqual(await durations(), { work: 60, short: 60, long: 90 });
    await button("Старт").click();
    await settings();
    await button("Сбросить настройки").click();
    assert.equal(await input("work").inputValue(), "25");
    await button("Закрыть окно").click();
    assert.deepEqual(await durations(), { work: 60, short: 60, long: 90 });
    await settings();
    assert.equal(await input("work").inputValue(), "60");
    await button("Сбросить настройки").click();
    await button("Сохранить").click();
    assert.deepEqual(await durations(), { work: 25, short: 5, long: 15 });
    await button("Пауза").waitFor();
    await button("Сброс").click();
    assert.equal(await page.getByRole("timer").innerText(), "25:00");

    await button("Задачи на день").click();
    await button("Добавить задачу").click();
    await checkPill("Сохранить", green);
    await paste(input("title"), "Я".repeat(121));
    assert.equal((await input("title").inputValue()).length, 120);
    await page.getByText("120 / 120", { exact: true }).waitFor();
    const title = "Прочитать главу";
    const note = "Страницы 8–19\nВыписать понятия";
    await input("title").fill(title);
    await page.getByRole("switch", { name: "Добавить заметку" }).check();
    await paste(input("note"), "ж".repeat(1001));
    assert.equal((await input("note").inputValue()).length, 1000);
    await page.getByText("1000 / 1000", { exact: true }).waitFor();
    await paste(input("category"), "ж".repeat(41));
    assert.equal((await input("category").inputValue()).length, 40);
    await page.getByText("40 / 40", { exact: true }).waitFor();
    await button("Средний").click();
    await button("Средний").click();
    assert.equal(await button("Средний").getAttribute("aria-pressed"), "false");
    await button("Высокий").click();
    await input("note").fill(note);
    await page
      .getByRole("switch", { name: "Добавить время выполнения" })
      .check();
    await input("minutes").fill("30");
    await button("Сохранить").click();
    await page.reload();
    await openTask(title);
    await card.getByText(note).waitFor();
    await card.getByText("Высокий", { exact: true }).waitFor();
    await checkPill("Начать работу", yellow);
    await checkPill("Редактировать", blue);
    await checkPill("Выполнить задачу", green);
    await card.getByRole("button", { name: "Начать работу" }).click();
    await button("Пауза").waitFor();
    await button(`Выбрать задачу: ${title}`).waitFor();
    await button("Задачи на день").click();
    await openTask(title);
    const box = await card.boundingBox();
    const frame = await page.locator(".paper-frame").boundingBox();
    assert(box.x >= frame.x && box.x + box.width <= frame.x + frame.width + 1);
    await card.getByRole("button", { name: "Редактировать" }).click();
    await checkPill("Сохранить", green);
    await paste(input("title"), "Б".repeat(121));
    assert.equal((await input("title").inputValue()).length, 120);
    await input("title").fill(title);
    await input("note").fill(note + "!");
    await button("Изменить дату выполнения вручную").click();
    const selectDay = (day) =>
      page.locator(`.calendar-paper [data-date="${day}"]`).last().click();
    await selectDay("2026-12-09");
    await input("start").fill("12:15");
    await button("Разместить").click();
    let [task] = await savedTasks();
    assert.equal(task.schedule_blocks[0].starts_at, "2026-12-09T12:15:00.000Z");
    assert.equal(task.note, note + "!");
    await button("Закрыть расписание дня").click();
    await page
      .locator(".fc-event-title")
      .filter({ hasText: title })
      .first()
      .click();
    await card.getByRole("button", { name: "Редактировать" }).click();
    await button("Помочь подобрать время").click();
    await selectDay("2026-12-10");
    await button("Подтвердить время").click();
    [task] = await savedTasks();
    assert.equal(task.planned_date, "2026-12-10");
    assert.equal(task.schedule_blocks.length, 1);
    await openTask(title);
    await card.getByRole("button", { name: "Выполнить задачу" }).click();
    assert.equal((await savedTasks())[0].completed, true);

    const legacy = "Р".repeat(142);
    await page.evaluate(
      ({ task, legacy }) => {
        localStorage.setItem(
          "study-planner.tasks.v2",
          JSON.stringify({
            version: 2,
            tasks: [
              {
                ...task,
                title: legacy,
                planned_date: null,
                deadline: null,
                schedule_blocks: [],
                completed: false,
              },
            ],
          }),
        );
      },
      { task, legacy },
    );
    await page.reload();
    await button("Календарь").click();
    await button(legacy).click();
    await card.getByRole("heading", { name: legacy }).waitFor();
    const labels = await card.locator("dt").allTextContents();
    assert(
      !labels.includes("Дата выполнения") &&
        !labels.includes("Срок выполнения"),
    );
    await card.getByRole("button", { name: "Редактировать" }).click();
    await input("category").fill("Учёба");
    await button("Сохранить").click();
    [task] = await savedTasks();
    assert.equal(task.title, legacy);
    assert.equal(task.planned_date, null);
    assert.equal(task.category, "Учёба");
    await context.close();
  }
  console.log(
    "Task cards, notes, title limits, both rescheduling methods and Pomodoro limits/reset: PASS",
  );
} finally {
  await browser.close();
}
