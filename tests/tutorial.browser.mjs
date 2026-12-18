import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin = process.env.APP_URL ?? "http://localhost:5173";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  throw new Error("Run only against a local test instance");
const browser = await launchBrowser();
const context = await browser.newContext({
  viewport: { width: 1366, height: 800 },
});
const page = await context.newPage();
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(30000);
const errors = [];
const reports = [];
page.on("pageerror", (error) => {
  errors.push(error.message);
  console.error(error.message);
});
page.on("request", (r) => {
  if (r.url().endsWith("/game")) reports.push(r.postDataJSON()?.type);
});
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const target = (id) => page.locator('[data-guide="' + id + '"]').first();
const act = (id) => target(id).click();
const next = () => click("Далее");
const detail = (name) => page.locator('[name="' + name + '"]').first();
const seen = new Set();
const tip = page.locator(".tutorial-tip");
const login = "study-" + crypto.randomUUID().slice(0, 10);
const password = crypto.randomUUID();
const profile = async () =>
  (await (await context.request.get(origin + "/api/account/session")).json())
    .profile;
const state = async () =>
  (
    await context.request.post(origin + "/api/account/game", {
      headers: { origin },
      data: { id: (await profile()).id, zone: "UTC", type: "state" },
    })
  ).json();
async function resume(name, signIn = false) {
  if (signIn) {
    const logout = await context.request.post(origin + "/api/account/logout", {
      headers: { origin },
      data: {},
    });
    assert.equal(logout.status(), 200);
  }
  await page.reload();
  if (signIn) {
    await detail("login").fill(login);
    await detail("password").fill(password);
    await click("Войти");
  }
  await click("Продолжить обучение");
  await step(name);
}
const shot = async (n) =>
  page.screenshot({
    path: "work/tour-" + page.viewportSize().width + "-" + n + ".png",
  });
async function step(name) {
  if (process.env.DEBUG_TOUR) console.log(name);
  await page.locator('[data-step="' + name + '"]').waitFor();
  await page.evaluate(
    () =>
      new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
  await page.locator(".tour-ring").waitFor();
  const number = await tip.locator("progress").evaluate((el) => el.value);
  seen.add(number);
  const box = await tip.boundingBox();
  assert(
    box &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= page.viewportSize().width + 1 &&
      box.y + box.height <= page.viewportSize().height + 1,
    name + " tooltip in viewport",
  );
  const ring = await page.locator(".tour-ring").boundingBox();
  assert(ring, name + " missing highlight");
  assert(
    ring.width > 0 &&
      ring.height > 0 &&
      (box.x + box.width <= ring.x ||
        box.x >= ring.x + ring.width ||
        box.y + box.height <= ring.y ||
        box.y >= ring.y + ring.height),
    name + " overlapping highlight: " + JSON.stringify({ box, ring }),
  );
  const header = await tip.locator(".tour-heading").boundingBox();
  assert(header && header.height <= 44, name + " title or buttons wrapped");
  assert(
    (await tip.locator("strong").boundingBox()).height < 25,
    name + " wrapping heading",
  );
  if (process.env.TOUR_SHOTS) await shot(name);
}
async function walkthrough(replay) {
  const keep = async () => target("keep").locator("input").check();
  await step("first-add");
  await act("add-task");
  await step("first-title");
  if (!replay) {
    await click("Закрыть форму");
    await step("first-add");
    await act("add-task");
    await step("first-title");
    await page.setViewportSize({ width: 390, height: 844 });
    await step("first-title");
    await page.setViewportSize({ width: 1366, height: 800 });
    await step("first-title");
  }
  assert(await button("Далее").isDisabled());
  await detail("title").fill("Прочитать книгу");
  await next();
  for (const name of [
    "first-note",
    "first-category",
    "first-priority",
    "first-duration",
    "first-deadline",
    "first-method",
    "first-keep",
  ]) {
    await step(name);
    if (name === "first-note" && !replay) {
      await act("note");
      await detail("note").fill("Начать с первой страницы");
    }
    if (name === "first-priority" && !replay) {
      await click("Средний");
      await resume(name);
      assert.equal(await detail("title").inputValue(), "Прочитать книгу");
      assert.equal(
        await detail("note").inputValue(),
        "Начать с первой страницы",
      );
      assert.equal(
        await button("Средний").getAttribute("aria-pressed"),
        "true",
      );
    }
    if (name === "first-category") {
      await click("Предыдущая подсказка");
      await step("first-note");
      await next();
    }
    await next();
  }
  await step("first-save");
  await act("save-task");
  await step("first-open");
  await page.locator('.unplaced-task[title="Прочитать книгу"]').click();
  await step("first-edit");
  await act("edit");
  await step("first-update");
  await detail("title").fill("Прочитать главу");
  await act("save-task");
  await step("first-list");
  await act("nav-tasks");
  await step("first-check");
  await click("Выполнено: Прочитать главу");
  await step("first-done");
  await next();
  await step("calendar");
  await act("nav-calendar");
  await step("week");
  assert((await page.locator(".fc-event").count()) >= 3);
  if (!replay) {
    await resume("week", true);
  }
  await next();
  await step("week-next");
  await act("next-week");
  await step("drag");
  if (replay) {
    await next();
    await step("day-open");
    await page.locator("th[data-date] [data-navlink]").first().click();
  } else {
    await page.locator('.unplaced-task[title="Полить цветы"]').hover();
    const cell = await page
      .locator("td.fc-daygrid-day[data-date]")
      .last()
      .boundingBox();
    await page.mouse.down();
    await page.mouse.move(cell.x + cell.width / 2, cell.y + 16, { steps: 14 });
    await page.mouse.up();
    await page
      .locator('[data-guide="day"]')
      .getByText("Полить цветы", { exact: true })
      .waitFor();
  }
  await step("day-see");
  await next();
  await step("day-add");
  await act("day-add");
  await step("day-title");
  await detail("title").fill(replay ? "Черновик" : "Мой план");
  await next();
  await step("day-start");
  await next();
  await step("day-save");
  if (!replay) {
    await keep();
    await resume("day-save");
    assert.equal(await detail("title").inputValue(), "Мой план");
    assert(await target("keep").locator("input").isChecked());
  }
  await act("save-task");
  await step("day-move");
  await next();
  await step("day-close");
  await act("close-day");
  await step("event-about");
  await next();
  await step("event-add");
  await act("add-event");
  await step("event-title");
  await detail("title").fill(replay ? "Занятие" : "Встреча");
  await next();
  await step("event-date");
  if (!replay) {
    await resume("event-date");
    assert.equal(await detail("title").inputValue(), "Встреча");
  }
  await next();
  await step("event-repeat");
  await next();
  await step("event-save");
  if (!replay) await keep();
  await act("save-event");
  await step("smart-about");
  await next();
  await step("smart-add");
  await act("add-task");
  await step("smart-title");
  await detail("title").fill("Сделать зарядку");
  await next();
  await step("smart-duration");
  await act("duration");
  await step("smart-length");
  await detail("minutes").fill("15");
  await next();
  await step("smart-method");
  await act("assisted");
  await step("smart-save");
  if (!replay) {
    await detail("hours").fill("10");
    await act("save-task");
    await page
      .getByText("Не удалось найти подходящее свободное время.", {
        exact: false,
      })
      .waitFor();
    await step("smart-save");
    assert.match(await tip.innerText(), /Уменьши длительность/);
    await detail("hours").fill("0");
    await act("save-task");
    await step("smart-options");
    await click("Закрыть варианты размещения");
    await step("smart-save");
    await resume("smart-save");
    assert.equal(await detail("minutes").inputValue(), "15");
    assert.equal(await detail("title").inputValue(), "Сделать зарядку");
  }
  await act("save-task");
  await step("smart-options");
  await next();
  await step("smart-more");
  await act("more");
  await next();
  await step("smart-place");
  const chosen = await page
    .locator(".option-card")
    .first()
    .getAttribute("data-day");
  if (!replay) {
    // Reject the first write, then delay only rendering the saved event.
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.endsWith("tutorial.examples") && JSON.parse(value).ids.smart) {
          Storage.prototype.setItem = save;
          throw new Error("Нет места для записи");
        }
        return save.call(this, key, value);
      };
    });
    await act("place");
    await page.getByText("Нет места для записи", { exact: true }).waitFor();
    await step("smart-place");
    assert.match(await tip.innerText(), /повтори попытку/);
  }
  const hide = await page.addStyleTag({
    content: ".fc-event[data-task-id] {display:none!important}",
  });
  await act("place");
  await button("Показать задачу").waitFor();
  assert.equal(await tip.getAttribute("data-step"), "smart-place");
  await hide.evaluate((el) => el.remove());
  await step("smart-result");
  async function checkResult() {
    const card = page
      .locator(
        '.fc-dayGridWeek-view td[data-date="' +
          chosen +
          '"] .fc-event[data-task-id]',
      )
      .filter({ hasText: "Сделать зарядку" });
    await card.waitFor();
    const box = await card.boundingBox(),
      ring = await page.locator(".tour-ring").boundingBox();
    assert(
      box &&
        ring &&
        Math.abs(box.x - ring.x) < 6 &&
        Math.abs(box.y - ring.y) < 6,
      "real placement highlight",
    );
    const id = await card.getAttribute("data-task-id");
    const task = await page.evaluate(
      (id) =>
        Object.keys(sessionStorage)
          .filter((k) => k.endsWith(".tutorial.examples"))
          .flatMap((k) => JSON.parse(sessionStorage[k]).tasks)
          .find((t) => t.id === id),
      id,
    );
    assert.equal(task.planned_date, chosen);
    assert(task.schedule_blocks.length > 0);
    assert.equal(
      await page.locator('.fc-event[data-task-id="' + id + '"]').count(),
      1,
    );
  }
  await checkResult();
  if (!replay) {
    if (process.env.SECOND_BROWSER) {
      // No cookies, local storage or input from the original page. Restore
      // the example from the account at the actual highlighted lesson.
      const id = (await profile()).id;
      await page.waitForFunction(
        (id) => !sessionStorage.getItem("account." + id + ".plan.pending"),
        id,
      );
      const other = await launchBrowser(process.env.SECOND_BROWSER);
      try {
        const second = await other.newPage({
          viewport: { width: 1366, height: 800 },
        });
        const auth = await second.request.post(origin + "/api/account/login", {
          headers: { origin },
          data: { login, password },
        });
        assert.equal(auth.status(), 200);
        await second.goto(origin);
        await second
          .getByRole("button", { name: "Продолжить обучение" })
          .click();
        await second.locator('[data-step="smart-result"]').waitFor();
        await second
          .locator('td[data-date="' + chosen + '"] .placed-task[data-task-id]')
          .filter({ hasText: "Сделать зарядку" })
          .waitFor();
        console.log(
          "Placed lesson task restored from a different browser: PASS",
        );
      } finally {
        await other.close();
      }
      await page.bringToFront();
    }
    await resume("smart-result");
    await checkResult();
  }
  await next();
  await step("timer");
  await act("nav-timer");
  await step("timer-about");
  await next();
  await step("timer-pick");
  await act("choose-task");
  await step("timer-choice");
  await target("picker").locator("button").first().click();
  await step("timer-start");
  await act("toggle");
  await step("timer-pause");
  await act("toggle");
  await step("timer-resume");
  await act("toggle");
  await step("timer-reset");
  await act("reset");
  await step("timer-rounds");
  await next();
  await step("timer-settings");
  await act("settings");
  await step("timer-minutes");
  if (replay) {
    await detail("work").fill("42");
    await click("Сохранить");
  } else {
    await next();
    await step("timer-close");
    await act("timer-close");
  }
  await step("pet");
  await next();
  await step("pet-coins");
  await next();
  await step("rewards");
  await act("nav-rewards");
  for (const name of ["daily", "progress", "weekly", "coins"]) {
    await step(name);
    await next();
  }
  await step("shop");
  await act("nav-shop");
  await step("coats");
  await next();
  for (const [name, slot] of [
    ["neck", "neck"],
    ["clothes", "clothes"],
    ["bowls", "room"],
    ["hats", "hat"],
  ]) {
    await step(name);
    await act("category-" + slot);
  }
  await step("try");
  if (replay) await act("category-room");
  const item = replay ? "Клубничная миска" : "Шапка Санты";
  await click("Примерить: " + item);
  await step("cancel");
  await page
    .locator(
      '.pet-outfit [data-item="' + (replay ? "strawberry" : "santa") + '"]',
    )
    .waitFor();
  await act("end-preview");
  await step("buy");
  if (!replay) assert.match(await tip.innerText(), /20 монет/);
  if (replay) {
    await click("Примерить: Лунная миска");
    await page.locator('.pet-outfit [data-item="moon"]').waitFor();
    await act("end-preview");
    await click("Купить: Клубничная миска, 10 монет");
    await step("confirm");
    await click("Нет");
    await step("buy");
    await click("Пропустить покупку");
  } else {
    await click("Купить: Шапка Санты, 10 монет");
    await step("confirm");
    await click("Нет");
    await step("buy");
    await click("Купить: Шапка Санты, 10 монет");
    await step("confirm");
    await click("Да");
    await step("owned");
    await next();
    await step("remove");
    await click("Выбрать: Без головного убора");
    await button("Выбрано: Без головного убора").waitFor();
    await click("Выбрать: Шапка Санты");
    await button("Выбрано: Шапка Санты").waitFor();
    await next();
  }
  await page.getByText("Теперь ты готов!", { exact: true }).waitFor();
  await shot("finish");
  await click("Начать планировать");
  await button("Добавить задачу").waitFor();
  assert.equal(await tip.count(), 0);
}
try {
  await mkdir("work", { recursive: true });
  await page.goto(origin);
  await detail("login").fill(login);
  await detail("password").fill(password);
  await detail("repeat").fill(password);
  await click("Создать аккаунт");
  await page.getByRole("radio", { name: "Кот" }).check();
  await click("Сохранить профиль");
  await page.getByText("Добро пожаловать!", { exact: true }).waitFor();
  assert.equal((await state()).balance, 20);
  await shot("welcome");
  await click("Пройти обучение");
  await walkthrough(false);
  const completed = await state();
  assert.equal(completed.balance, 25);
  assert.deepEqual(completed.equipped, { hat: "santa" });
  assert.equal(completed.quests.find((q) => q.id === "week-tasks").progress, 1);
  const user = await profile();
  const data = async () => {
    await page.waitForFunction(
      (id) => !sessionStorage.getItem("account." + id + ".plan.pending"),
      user.id,
    );
    const { plan } = await (
      await context.request.post(origin + "/api/account/plan", {
        headers: { origin },
        data: { id: user.id },
      })
    ).json();
    return {
      tasks: plan.tasks,
      events: plan.events,
      practice: plan.lesson.examples,
      minutes: plan.minutes,
    };
  };
  const saved = await data();
  assert.deepEqual(
    saved.tasks.map((t) => t.title),
    ["Мой план"],
  );
  assert.deepEqual(
    saved.events.map((t) => t.title),
    ["Встреча"],
  );
  assert.equal(saved.practice, null);
  await page.reload();
  await click("Аккаунт");
  assert.deepEqual(
    await page
      .getByRole("region", { name: "Меню аккаунта" })
      .getByRole("button")
      .allTextContents(),
    ["Изменить профиль", "Пройти обучение", "Выйти"],
  );
  await click("Пройти обучение");
  await step("first-add");
  await act("add-task");
  await step("first-title");
  await detail("title").fill("Временная задача");
  await click("Завершить обучение досрочно");
  assert.deepEqual(await data(), saved);
  await page.setViewportSize({ width: 320, height: 640 });
  await click("Аккаунт");
  await click("Пройти обучение");
  await walkthrough(true);
  assert.deepEqual(await data(), saved);
  assert.deepEqual(await state(), completed);
  assert(!reports.includes("begin") && !reports.includes("timer"));
  // A personal timer stays paused across a replay, including a tab reload.
  await act("nav-timer");
  await act("toggle");
  await page.waitForFunction(
    () => document.querySelector(".pom-count")?.textContent === "24:59",
  );
  await click("Аккаунт");
  await click("Пройти обучение");
  await step("first-add");
  await resume("first-add");
  await click("Завершить обучение досрочно");
  await act("nav-timer");
  await page.locator(".pom-start").waitFor();
  assert.match(await page.locator(".pom-count").innerText(), /^24:/);
  await act("reset");
  assert.deepEqual(await data(), saved);
  assert.equal((await state()).balance, completed.balance);
  assert.deepEqual(
    [...seen].sort((a, b) => a - b),
    Array.from({ length: 76 }, (_, i) => i + 1),
  );
  assert.deepEqual(errors, []);
  console.log(
    "New account, 20 coins once, resume, real records, demo cleanup, purchase and mobile replay: PASS",
  );
} catch (error) {
  console.error(error);
  try {
    console.log(
      await tip.allTextContents(),
      await page.locator("dialog[open]").count(),
      await page.locator("[role=alert]").allTextContents(),
    );
    await shot("failure");
  } catch {
    /* Keep the original error if navigation was interrupted. */
  }
  throw error;
} finally {
  await browser.close();
}
