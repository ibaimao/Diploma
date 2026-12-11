import { chromium } from "playwright";
import assert from "node:assert/strict";
import { usePlannerFixture } from "./planner-session.mjs";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
});
try {
  for (const width of [1338, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 754 },
      timezoneId: "UTC",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.install({ time: new Date("2027-06-07T07:00:00Z") });
    await usePlannerFixture(page);
    await page.goto(process.env.APP_URL ?? "http://localhost:5173");
    const eventsKey = "account.planner-test.study-planner.events.v1";
    const tasksKey = "account.planner-test.study-planner.tasks.v2";
    const selected = "2027-06-21";
    await page.evaluate(
      ({ eventsKey, tasksKey, selected }) => {
        localStorage.setItem(
          eventsKey,
          JSON.stringify({
            version: 1,
            events: [
              {
                id: "class",
                title: "Семинар",
                date: "2027-06-07",
                start: "15:00",
                end: "16:00",
                weekly: true,
              },
            ],
          }),
        );
        localStorage.setItem(
          tasksKey,
          JSON.stringify({
            version: 2,
            tasks: [
              {
                id: "call",
                title: "Созвон",
                planned_date: selected,
                planned_start: "11:15",
                deadline: null,
                estimated_minutes: null,
                actual_minutes: 0,
                category: "",
                priority: "none",
                completed: false,
                schedule_blocks: [],
              },
            ],
          }),
        );
      },
      { eventsKey, tasksKey, selected },
    );
    await page.reload();
    const btn = (name, root = page) =>
      root.getByRole("button", { name, exact: true });
    const editor = page.locator("dialog.task-dialog");
    const options = page.getByRole("dialog", { name: "Варианты размещения" });
    const schedule = page.getByRole("dialog", { name: "Расписание дня" });
    const cards = options.locator(".option-card");
    const saved = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).tasks,
        tasksKey,
      );
    await btn("Календарь").click();
    await btn("Добавить задачу").click();
    await editor.locator("[name=title]").fill("Доклад");
    await editor.getByLabel("Помочь подобрать время").check();
    await btn("Сохранить", editor).click();
    await editor.getByText(/Для подбора времени укажите/).waitFor();
    await editor.locator("[name=hours]").fill("9");
    await btn("Сохранить", editor).click();
    await editor.getByRole("alert").filter({ hasText: "14 дней" }).waitFor();
    assert.equal(await editor.locator("[name=title]").inputValue(), "Доклад");
    await editor.locator("[name=hours]").fill("1");
    await editor.locator("[name=minutes]").fill("15");
    await btn("Сохранить", editor).click();
    await options.waitFor();
    const keys = () =>
      cards.evaluateAll((nodes) =>
        nodes.map(
          (node) =>
            node.dataset.day +
            " " +
            node.querySelector("li.proposed small").textContent,
        ),
      );
    const initial = await keys();
    assert.equal(new Set(initial.map((x) => x.slice(0, 10))).size, 3);
    await btn("Подобрать другое время", options).click();
    assert.equal(new Set([...initial, ...(await keys())]).size, 6);
    assert.equal(
      await options.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.getBoundingClientRect().right <= innerWidth,
      ),
      true,
    );
    assert.equal((await saved()).length, 1);
    await btn("Закрыть варианты размещения", options).click();
    assert.equal(await editor.locator("[name=minutes]").inputValue(), "15");
    await btn("Закрыть форму", editor).click();
    await btn("Месяц").click();
    const openDay = async () =>
      page
        .locator(`td[data-date="${selected}"] .fc-daygrid-day-number`)
        .click();
    await openDay();
    await btn("Добавить задачу", schedule).click();
    assert.equal(await editor.getByText("Способ планирования").count(), 0);
    await editor.locator("[name=title]").fill("Подготовить макет");
    await btn("Средний", editor).click();
    await editor
      .getByRole("switch", { name: "Добавить время выполнения" })
      .check();
    await editor.locator("[name=minutes]").fill("25");
    await editor
      .getByRole("switch", { name: "Добавить срок выполнения" })
      .check();
    await editor.locator("[name=deadline_date]").fill(selected);
    await editor.getByRole("switch", { name: "Указать точное время" }).check();
    await editor.locator("[name=deadline_time]").fill("08:24");
    await editor.getByRole("switch", { name: "Подобрать время" }).check();
    await editor
      .getByRole("alert")
      .filter({ hasText: "Не удалось найти" })
      .waitFor();
    await editor.locator("[name=deadline_time]").fill("08:25");
    await btn("Сохранить", editor).click();
    await options.waitFor();
    assert.equal(await cards.count(), 1);
    await options
      .getByRole("status")
      .filter({ hasText: "Это все подходящие варианты" })
      .waitFor();
    await btn("Закрыть варианты размещения", options).click();
    await editor.locator("[name=deadline_time]").fill("08:26");
    await btn("Сохранить", editor).click();
    await options.waitFor();
    assert.equal(await cards.count(), 2);
    assert.deepEqual(await keys(), [
      selected + " 08:00 – 08:25",
      selected + " 08:01 – 08:26",
    ]);
    assert.deepEqual(await cards.first().locator("li span").allTextContents(), [
      "Подготовить макет",
      "Созвон",
      "Семинар",
    ]);
    assert(await btn("Подобрать другое время", options).isDisabled());
    await page.screenshot({ path: `work/slot-options-${width}.png` });
    await page.evaluate(
      ({ key, selected }) => {
        const data = JSON.parse(localStorage.getItem(key));
        data.events.push({
          id: "race",
          title: "Новая встреча",
          date: selected,
          start: "08:00",
          end: "08:01",
          weekly: false,
        });
        localStorage.setItem(key, JSON.stringify(data));
      },
      { key: eventsKey, selected },
    );
    await btn("Разместить", cards.first()).click();
    await options
      .getByRole("alert")
      .filter({ hasText: "больше недоступно" })
      .waitFor();
    assert.equal((await saved()).length, 1);
    await btn("Разместить", cards.last()).click();
    await page
      .locator(".fc-dayGridWeek-view .placed-task")
      .filter({ hasText: "Подготовить макет" })
      .waitFor();
    assert.equal(await options.count(), 0);
    const task = (await saved()).find((t) => t.title === "Подготовить макет");
    assert.equal(task.planned_date, selected);
    assert.equal(
      task.schedule_blocks[0].starts_at,
      selected + "T08:01:00.000Z",
    );
    await page.locator(`th[data-date="${selected}"] [data-navlink]`).click();
    await btn("Добавить задачу", schedule).click();
    await editor.locator("[name=title]").fill("Звонок вечером");
    await editor.locator("[name=start]").fill("23:07");
    await btn("Сохранить", editor).click();
    await schedule.getByText("23:07", { exact: true }).waitFor();
    assert.equal((await saved()).at(-1).planned_start, "23:07");
    await btn("Открыть: Звонок вечером", schedule).click();
    const detail = page.getByRole("dialog", { name: "Карточка задачи" });
    await btn("Редактировать", detail).click();
    await editor.locator("[name=start]").fill("22:45");
    await editor
      .getByRole("switch", { name: "Добавить время выполнения" })
      .check();
    await editor.locator("[name=hours]").fill("1");
    await editor.locator("[name=minutes]").fill("15");
    await editor.getByText(/22:45 – 00:10/).waitFor();
    await btn("Сохранить", editor).click();
    const edited = (await saved()).at(-1);
    assert.equal(edited.planned_start, undefined);
    assert.equal(
      edited.schedule_blocks[0].starts_at,
      selected + "T22:45:00.000Z",
    );
    assert.equal(edited.schedule_blocks[0].ends_at, "2027-06-22T00:10:00.000Z");
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    "Chromium: ranked options, saved drafts, one/two/no slots, stale confirmation, start-only and chosen week at 1338/320 px: PASS",
  );
} finally {
  await browser.close();
}
