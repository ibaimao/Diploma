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
    const previous = btn("Предыдущие варианты", options);
    const forward = btn("Следующие варианты", options);
    const other = btn("Подобрать другое время", options);
    const colors = () =>
      cards.evaluateAll((nodes) =>
        nodes.map((el) => getComputedStyle(el).backgroundColor),
      );
    const green = "rgb(225, 237, 223)";
    const blue = "rgb(215, 233, 250)";
    const pink = "rgb(249, 223, 223)";
    const snapshot = async () => ({
      slots: await keys(),
      colors: await colors(),
    });
    const initial = await snapshot();
    assert.equal(new Set(initial.slots.map((x) => x.slice(0, 10))).size, 3);
    assert.deepEqual(initial.colors, [green, blue, pink]);
    assert.equal(await previous.count(), 0);
    assert.equal(await forward.count(), 0);
    await other.click();
    const second = await snapshot();
    assert.equal(new Set([...initial.slots, ...second.slots]).size, 6);
    assert.equal(await forward.count(), 0);
    await other.click();
    const third = await snapshot();
    await previous.click();
    assert.deepEqual(await snapshot(), second);
    const backBox = await previous.boundingBox();
    const nextBox = await forward.boundingBox();
    const closeBox = await btn(
      "Закрыть варианты размещения",
      options,
    ).boundingBox();
    assert.equal(backBox.y, closeBox.y);
    assert.equal(backBox.width, backBox.height);
    assert.equal(backBox.width, closeBox.width);
    assert.equal(backBox.height, closeBox.height);
    assert(Math.abs(backBox.x - (width - closeBox.x - closeBox.width)) < 1);
    assert(
      nextBox.x > backBox.x + backBox.width &&
        nextBox.x + nextBox.width < closeBox.x,
    );
    await page.screenshot({ path: `work/placement-history-${width}.png` });
    await forward.click();
    assert.deepEqual(await snapshot(), third);
    await previous.click();
    await previous.click();
    assert.deepEqual(await snapshot(), initial);
    assert.equal(await previous.count(), 0);
    await forward.click();
    assert.deepEqual(await snapshot(), second);
    // The first proposal was taken while a different page was open.
    await page.evaluate(
      ({ key, first }) => {
        const data = JSON.parse(localStorage.getItem(key));
        data.events.push({
          id: "new",
          title: "Консультация",
          weekly: false,
          date: first.slice(0, 10),
          start: first.slice(11, 16),
          end: first.slice(-5),
        });
        localStorage.setItem(key, JSON.stringify(data));
      },
      { key: eventsKey, first: initial.slots[0] },
    );
    await previous.click();
    assert.deepEqual(await keys(), initial.slots.slice(1));
    assert.deepEqual(await colors(), initial.colors.slice(1));
    await forward.click();
    assert.deepEqual(await snapshot(), second);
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
    await editor
      .getByRole("switch", { name: "Добавить срок выполнения" })
      .check();
    await editor.locator("[name=deadline_date]").fill("2027-06-09");
    await btn("Сохранить", editor).click();
    await options.waitFor();
    assert.equal(await previous.count(), 0);
    assert.equal(await forward.count(), 0);
    // Both earlier days have commitments. The lightest day is ranked first.
    const rankedDates = (await keys()).map((key) => key.slice(0, 10));
    assert.deepEqual(rankedDates, ["2027-06-09", "2027-06-07", "2027-06-08"]);
    assert.deepEqual(await colors(), [pink, green, blue]);
    await btn("Закрыть варианты размещения", options).click();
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
    assert.equal(await cards.count(), 1);
    await btn("Закрыть варианты размещения", options).click();
    await editor.locator("[name=deadline_time]").fill("08:55");
    await btn("Сохранить", editor).click();
    await options.waitFor();
    assert.equal(await cards.count(), 2);
    assert.deepEqual(await colors(), [green, green]);
    assert.equal(await cards.locator(".proposed.priority-medium").count(), 2);
    assert.deepEqual(await keys(), [
      selected + " 08:00 – 08:25",
      selected + " 08:30 – 08:55",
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
    assert.deepEqual(await keys(), [selected + " 08:30 – 08:55"]);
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
      selected + "T08:30:00.000Z",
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
    assert.equal(await editor.getByText(/22:45 – 00:10/).count(), 0);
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
  await checkLocalTime(browser);
  console.log(
    "Chromium: placement history, local time, colors, distinct suggestions, stale confirmation and chosen week at 1338/320 px: PASS",
  );
} finally {
  await browser.close();
}

// The local day is already Monday while UTC is still Sunday.
async function checkLocalTime(browser) {
  const context = await browser.newContext({
    viewport: { width: 1300, height: 800 },
    timezoneId: "Asia/Tokyo",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.clock.install({ time: new Date("2027-06-07T07:50:00+09:00") });
  await usePlannerFixture(page);
  await page.goto(process.env.APP_URL ?? "http://localhost:5173");
  await page.evaluate(() => {
    const day = "2027-06-07";
    const task = (title, start, end) => ({
      id: title,
      title,
      planned_date: day,
      deadline: null,
      estimated_minutes: null,
      actual_minutes: 0,
      category: "",
      priority: "none",
      completed: false,
      schedule_blocks: start
        ? [
            {
              id: title + "-block",
              starts_at: day + "T" + start + ":00+09:00",
              ends_at: day + "T" + end + ":00+09:00",
            },
          ]
        : [],
    });
    const event = (title, start, end) => ({
      id: title,
      title,
      date: day,
      start,
      end,
      weekly: false,
    });
    localStorage.setItem(
      "account.planner-test.study-planner.tasks.v2",
      JSON.stringify({
        version: 2,
        tasks: [
          task("Законченная встреча", "06:00", "06:30"),
          task("Текущее задание", "07:55", "08:00"),
          task("Дело без времени"),
          { ...task("Только начало"), planned_start: "07:40" },
          task("Будущее задание", "10:15", "10:40"),
        ],
      }),
    );
    localStorage.setItem(
      "account.planner-test.study-planner.events.v1",
      JSON.stringify({
        version: 1,
        events: [
          {
            ...event("Уже прошедшее занятие", "06:35", "07:00"),
            date: "2027-05-31",
            weekly: true,
          },
          event("Только окончание", "", "07:30"),
          event("Напоминание", "", ""),
          {
            ...event("Идёт сейчас", "07:40", "07:55"),
            date: "2026-06-07",
            yearly: true,
          },
          event("Дневная пара", "11:00", "11:40"),
        ],
      }),
    );
  });
  await page.reload();
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  await button("Добавить задачу").click();
  const editor = page.locator("dialog.task-dialog");
  await editor.locator("[name=title]").fill("Проверка часов");
  await editor
    .getByRole("switch", { name: "Добавить время выполнения" })
    .check();
  await editor.locator("[name=minutes]").fill("25");
  await editor.getByRole("switch", { name: "Подобрать время" }).check();
  const options = page.getByRole("dialog", { name: "Варианты размещения" });
  await options.waitFor();
  const cards = options.locator(".option-card");
  const titles = () => cards.first().locator("li span").allTextContents();
  const times = () => cards.locator("li.proposed small").allTextContents();
  const current = await titles();
  assert.equal(await cards.first().getAttribute("data-day"), "2027-06-07");
  assert(!current.includes("Законченная встреча"));
  assert(!current.includes("Уже прошедшее занятие"));
  assert(!current.includes("Только окончание"));
  for (const title of [
    "Текущее задание",
    "Только начало",
    "Дело без времени",
    "Идёт сейчас",
    "Будущее задание",
    "Напоминание",
    "Дневная пара",
  ]) {
    assert(current.includes(title), title);
  }
  const first = await times();
  assert.equal(first[0], "08:00 – 08:25");
  await page.clock.fastForward(6 * 60000);
  await options.getByText("Идёт сейчас").first().waitFor({ state: "detached" });
  assert((await titles()).includes("Текущее задание"));
  await button("Подобрать другое время", options).click();
  const second = await times();
  await page.clock.fastForward(5 * 60000);
  await button("Предыдущие варианты", options).click();
  assert.deepEqual(await times(), first.slice(1));
  assert(!(await titles()).includes("Текущее задание"));
  await button("Следующие варианты", options).click();
  assert.deepEqual(await times(), second);
  await page.clock.fastForward(70 * 60000);
  assert((await times()).every((time) => time.slice(0, 5) >= "09:11"));
  await button("Подобрать другое время", options).click();
  assert(
    (await times()).every(
      (time) =>
        time.slice(0, 5) >= "09:11" &&
        !first.includes(time) &&
        !second.includes(time),
    ),
  );
  await page.clock.fastForward(15 * 60 * 60000);
  await options.getByText("Эти варианты больше недоступны").waitFor();
  assert.equal(await cards.count(), 0);
  await button("Предыдущие варианты", options).click();
  assert.equal(await cards.count(), 0);
  await context.close();
}
