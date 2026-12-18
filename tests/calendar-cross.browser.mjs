import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const origin = process.env.APP_URL ?? "http://localhost:5173";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  throw new Error("Local test instances only");
const browser = await launchBrowser();
const errors = [];
const devices = [browser];
const credentials = {
  login: "cross-" + crypto.randomUUID().slice(0, 10),
  password: crypto.randomUUID(),
};
const guide = (key) => '[data-guide="' + key + '"]';
async function open(device) {
  const page = await device.newPage({ viewport: { width: 1440, height: 840 } });
  page.setDefaultTimeout(18000);
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
}
async function call(page, action, data) {
  const url = origin + "/api/account/" + action;
  const response = data
    ? await page.request.post(url, { headers: { origin }, data })
    : await page.request.get(url);
  assert.equal(response.status(), 200, action);
  return response.json();
}
async function geometry(page, mode) {
  const grid = page.locator(
    mode === "week" ? ".fc-dayGridWeek-view" : ".fc-dayGridMonth-view",
  );
  await grid.locator("td.fc-daygrid-day").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const rect = (el) => el.getBoundingClientRect();
    const headers = [...document.querySelectorAll(".fc-col-header-cell")].map(
      rect,
    );
    const cells = [...document.querySelectorAll("td.fc-daygrid-day")];
    const frame = document.querySelector(
      ".fc-scrollgrid-section-body .fc-scroller-harness",
    );
    return (
      headers.length === 7 &&
      cells.length >= 7 &&
      frame?.clientHeight > 160 &&
      Math.abs(rect(frame).top - headers[0].bottom) < 3 &&
      Math.abs(
        rect(frame).bottom - rect(document.querySelector(".fc-view")).bottom,
      ) < 3 &&
      cells.every((el, i) => {
        const col = headers[i % 7],
          r = rect(el);
        return (
          Math.abs(r.left - col.left) < 2 &&
          Math.abs(r.right - col.right) < 2 &&
          r.width > 24 &&
          r.height > 35 &&
          r.top >= rect(frame).top - 2 &&
          r.bottom <= rect(frame).bottom + 2
        );
      })
    );
  });
  const result = await grid.evaluate((root) => {
    const cells = [...root.querySelectorAll("td.fc-daygrid-day")];
    return {
      days: cells.map((el) => el.dataset.date),
      hits: cells.map((el) => {
        el.scrollIntoView({ block: "nearest", behavior: "instant" });
        const { x, y, width, height } = el.getBoundingClientRect();
        return (
          document
            .elementFromPoint(x + width / 2, y + height / 2)
            ?.closest("td[data-date]") === el
        );
      }),
    };
  });
  assert.equal(result.days.length % 7, 0);
  assert(mode === "week" ? result.days.length === 7 : result.days.length >= 28);
  assert(
    result.hits.every(Boolean),
    mode + " cells accept pointer input " + result.hits,
  );
  return result.days;
}
async function move(page, title, date) {
  const chip = page.locator('.unplaced-task[title="' + title + '"]');
  const cell = page.locator('td.fc-daygrid-day[data-date="' + date + '"]');
  await chip.hover();
  const box = await cell.boundingBox();
  assert(box);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.65, {
    steps: 18,
  });
  await page.mouse.up();
  const day = page.locator(guide("day"));
  await day.getByText(title, { exact: true }).waitFor();
  assert.equal(await day.getAttribute("data-day"), date);
  await page.locator(guide("close-day")).click();
  await cell.locator(".fc-event").filter({ hasText: title }).waitFor();
  assert.equal(await chip.count(), 0);
}

try {
  const page = await open(browser);
  await call(page, "register", {
    ...credentials,
    repeat: credentials.password,
  });
  const { id } = (await call(page, "session")).profile;
  await call(page, "profile", {
    id,
    avatar: "cat",
    name: "Тест",
    planning_areas: [],
  });
  await call(page, "tutorial", { id, step: "done" });
  await page.goto(origin);
  const act = (key) => page.locator(guide(key)).click();
  const field = (name) => page.locator('[name="' + name + '"]');
  const calendar = async () => {
    await act("nav-calendar");
    await page.locator("th[data-date]").first().waitFor();
  };
  await calendar();
  await geometry(page, "week");
  const add = async (title) => {
    await act("add-task");
    await field("title").fill(title);
    await act("save-task");
    await page.locator('.unplaced-task[title="' + title + '"]').waitFor();
  };
  const names = ["Доклад", "Экономика"];
  await add(names[0]);
  await add(names[1]);
  // Existing local records must upload on the first visit to the new version too.
  const key = "account." + id + ".study-planner.tasks.v2";
  await page.waitForFunction(
    (key) => JSON.parse(localStorage.getItem(key) ?? "[]").length === 2,
    "account." + id + ".study-planner.unplaced.v1",
  );
  await page.evaluate((key) => {
    const all = JSON.parse(localStorage.getItem(key));
    all.tasks.push({
      ...all.tasks[0],
      id: crypto.randomUUID(),
      title: "Архив",
    });
    localStorage.setItem(key, JSON.stringify(all));
  }, key);
  await page.reload();
  await calendar();
  const trayKey = "account." + id + ".study-planner.unplaced.v1";
  await page.waitForFunction(
    (key) => JSON.parse(localStorage[key]).length === 3,
    trayKey,
  );
  const device = process.env.SECOND_BROWSER
    ? await launchBrowser(process.env.SECOND_BROWSER)
    : browser;
  if (device !== browser) devices.push(device);
  const other = await open(device);
  await call(other, "login", credentials);
  await other.goto(origin);
  await other.locator(guide("nav-calendar")).click();
  await other.locator('.unplaced-task[title="Архив"]').waitFor();
  assert.deepEqual(
    (await other.locator(".unplaced-task").allTextContents()).sort(),
    [...names, "Архив"].sort(),
  );
  await page.bringToFront();
  await act("next-week");
  const days = await geometry(page, "week");
  const eventDay = days[2];
  await act("add-event");
  await field("title").fill("Лекция");
  await field("date").fill(eventDay);
  await act("save-event");
  const lecture = page
    .locator('td[data-date="' + eventDay + '"] .fc-event')
    .filter({ hasText: "Лекция" });
  await lecture.waitFor();
  await move(page, names[0], days[6]);
  await page.getByRole("button", { name: "Месяц", exact: true }).click();
  const month = await geometry(page, "month");
  assert(month.includes(days[6]));
  await move(page, names[1], days[4]);
  for (const [title, date] of [
    [names[0], days[6]],
    [names[1], days[4]],
    ["Лекция", eventDay],
  ]) {
    await page
      .locator('td[data-date="' + date + '"] .fc-event')
      .filter({ hasText: title })
      .waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await geometry(page, "month");
  await page.getByRole("button", { name: "Неделя", exact: true }).click();
  await geometry(page, "week");
  await page.waitForFunction(
    (key) => JSON.parse(localStorage[key]).length === 1,
    trayKey,
  );
  await other.reload();
  await other.locator(guide("nav-calendar")).click();
  await other.waitForFunction(
    () => document.querySelectorAll(".unplaced-task").length === 1,
  );
  assert.deepEqual(await other.locator(".unplaced-task").allTextContents(), [
    "Архив",
  ]);
  await page.reload();
  await calendar();
  await act("next-week");
  await lecture.waitFor();
  await page
    .locator('td[data-date="' + days[4] + '"] .fc-event')
    .filter({ hasText: names[1] })
    .waitFor();
  // Hold a real upload while the second session edits a different entry.
  // The stale write must retry without losing the other browser's edit.
  await page.setViewportSize({ width: 1440, height: 840 });
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = async (url, init) => {
      if (String(url).endsWith("/unplaced") && JSON.parse(init.body).tasks) {
        window.fetch = send;
        await new Promise((resolve) => {
          window.resumeUpload = resolve;
        });
      }
      return send(url, init);
    };
  });
  await add("Новая запись");
  await page.waitForFunction(() => !!window.resumeUpload);
  const remote = await call(other, "unplaced", { id });
  const tasks = JSON.parse(remote.payload);
  assert.equal(tasks.length, 1);
  tasks[0].title = "Переименованный архив";
  await call(other, "unplaced", { id, revision: remote.revision, tasks });
  await page.evaluate(() => window.resumeUpload());
  await page.locator('.unplaced-task[title="Переименованный архив"]').waitFor();
  const updated = await call(other, "unplaced", { id });
  assert.deepEqual(
    JSON.parse(updated.payload)
      .map((t) => t.title)
      .sort(),
    ["Новая запись", "Переименованный архив"],
  );
  assert.equal(await page.locator(".tray-warning").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Week, month, day hit testing, real drops, local dates, event, existing account, tray sync and reload: PASS",
  );
} finally {
  for (const instance of devices.reverse()) await instance.close();
}
