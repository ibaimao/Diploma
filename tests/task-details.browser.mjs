import { usePlannerFixture } from "./planner-session.mjs";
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
    await usePlannerFixture(page);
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
        () => JSON.parse(localStorage.getItem("account.planner-test.study-planner.tasks.v2")).tasks,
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
          localStorage.getItem("account.planner-test.study-planner.pomodoro.minutes"),
        ),
        null,
      );
      await input(phase).fill(String(max));
    }
    await button("Сохранить").click();
    const durations = () =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("account.planner-test.study-planner.pomodoro.minutes")),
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
    assert.equal(await page.locator(".field-limit").count(), 0);
    await input("title").fill("Я".repeat(120));
    assert.equal(await page.locator(".field-limit").count(), 0);
    await input("title").press("A");
    await page.getByText("Максимальная длина — 120 символов.").waitFor();
    await paste(input("title"), "Я".repeat(121));
    assert.equal((await input("title").inputValue()).length, 120);
    await page
      .getByText("Максимальная длина — 120 символов.", { exact: true })
      .waitFor();
    const title = "Прочитать главу";
    const note = "Страницы 8–19\nВыписать понятия";
    await input("title").fill(title);
    assert.equal(await page.locator("#task-title-limit").count(), 0);
    await page.getByRole("switch", { name: "Добавить заметку" }).check();
    await paste(input("note"), "ж".repeat(1001));
    assert.equal((await input("note").inputValue()).length, 1000);
    await page
      .getByText("Максимальная длина — 1000 символов.", { exact: true })
      .waitFor();
    await paste(input("category"), "ж".repeat(41));
    assert.equal((await input("category").inputValue()).length, 40);
    await page
      .getByText("Максимальная длина — 40 символов.", { exact: true })
      .waitFor();
    const picker = page.locator(".priority-picker");
    await picker.scrollIntoViewIfNeeded();
    const pickerGeometry = () =>
      picker.evaluate((el) => {
        const dialog = el.closest("dialog");
        return [
          dialog.scrollTop,
          ...[
            dialog,
            el,
            el.nextElementSibling,
            ...el.querySelectorAll("button"),
          ].flatMap((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return [x, y, width, height];
          }),
        ];
      });
    const before = await pickerGeometry();
    for (const priority of [
      "Низкий",
      "Средний",
      "Высокий",
      "Высокий",
      "Высокий",
    ]) {
      await button(priority).click();
      assert.deepEqual(await pickerGeometry(), before);
    }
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
    const actions = card.locator(".task-details-actions button");
    assert.equal(await actions.count(), 2);
    const edit = await card.getByRole("button", { name: "Редактировать" }).boundingBox();
    const close = await card.getByRole("button", { name: "Закрыть карточку" }).boundingBox();
    assert(edit.x + edit.width <= close.x && Math.abs(edit.y - close.y) < 2);
    assert.ok(
      await actions.evaluateAll((buttons) => {
        const boxes = buttons.map((el) => el.getBoundingClientRect());
        return buttons.every((el, i) => {
          const box = boxes[i];
          const text = document.createRange();
          text.selectNodeContents(el);
          const lines = [...text.getClientRects()];
          return (
            box.y === boxes[0].y &&
            (i === 0 || boxes[i - 1].right <= box.left) &&
            lines.every(
              (line) => line.left >= box.left && line.right <= box.right,
            ) &&
            box.right <= innerWidth &&
            box.left >= 0
          );
        });
      }),
    );
    await card.getByText("Запланировано", { exact: true }).waitFor();
    assert.equal(await card.getByText("Затрачено").count(), 0);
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
    await checkPill("Изменить дату выполнения вручную", blue);
    await checkPill("Помочь подобрать время", blue);
    const scheduling = page.locator(".reschedule-actions");
    const left = (await scheduling.boundingBox()).x;
    for (const action of await scheduling.getByRole("button").all()) {
      assert.equal((await action.boundingBox()).x, left);
    }
    await paste(input("title"), "Б".repeat(121));
    assert.equal((await input("title").inputValue()).length, 120);
    await input("title").fill(title);
    await input("note").fill(note + "!");
    await button("Изменить дату выполнения вручную").click();
    const unplaced = page.locator(".unplaced-task");
    const restore = button("Вернуть прежнее размещение");
    await restore.waitFor();
    assert.equal((await savedTasks())[0].planned_date, null);
    assert.equal(await page.locator(".placement-banner").count(), 0);
    await unplaced.dragTo(
      page.locator('td.fc-daygrid-day[data-date="2026-12-09"]'),
    );
    await input("start").fill("12:15");
    await button("Разместить").click();
    let [task] = await savedTasks();
    assert.equal(task.schedule_blocks[0].starts_at, "2026-12-09T12:15:00.000Z");
    assert.equal(task.note, note + "!");
    assert.equal(task.previous_placement,undefined);
    await button("Закрыть расписание дня").click();
    assert.equal(await restore.count(),0);
    await page
      .locator(".fc-event-title")
      .filter({ hasText: title })
      .first()
      .click();
    await card.getByRole("button", { name: "Редактировать" }).click();
    await button("Помочь подобрать время").click();
    const option = page.locator(".option-card").first();
    const suggestedDay = await option.getAttribute("data-day");
    await option.getByRole("button", {name:"Разместить"}).click();
    [task] = await savedTasks();
    assert.equal(task.planned_date, suggestedDay);
    assert.equal(task.schedule_blocks.length, 1);
    await page.locator(".placed-task").click();
    await card.getByRole("button", { name: "Выполнить задачу" }).click();
    assert.equal((await savedTasks())[0].completed, true);

    const legacy = "Р".repeat(142);
    await page.evaluate(
      ({ task, legacy }) => {
        localStorage.setItem(
          "account.planner-test.study-planner.tasks.v2",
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
    assert.ok(await page.getByLabel("Разместить вручную").isChecked());
    assert.equal(await page.locator(".reschedule-actions").count(), 0);
    const red = "rgb(239, 160, 149)";
    await checkPill("Удалить", red);
    await button("Удалить").click();
    await checkPill("Вернуться к задаче", yellow);
    await checkPill("Удалить навсегда", red);
    await button("Вернуться к задаче").click();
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
