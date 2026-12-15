import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { initGame, localGame } from "../server/sqlite-game.ts";
import { usePlannerFixture } from "./planner-session.mjs";

// A disposable server and the page share a virtual wall clock. Production
// requests cannot choose the server clock.
const db = new DatabaseSync(":memory:");
db.exec(
  "create table accounts(id text primary key);insert into accounts values ('planner-test')",
);
initGame(db);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({ timezoneId: "Asia/Kathmandu" });
  page.setDefaultTimeout(7500);
  const start = Date.parse("2026-12-13T23:40:00+05:45");
  await page.clock.install({ time: new Date(start - 2000) });
  await page.clock.pauseAt(new Date(start));
  await usePlannerFixture(page);
  const errors = [];
  let offline = false;
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/account/game", async (route) => {
    const body = route.request().postDataJSON();
    if (offline && body.type === "timer") return route.abort();
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({ json: localGame(db, "planner-test", body, now) });
  });
  await page.goto(process.env.APP_URL ?? "http://localhost:5173");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const waitProgress = async (index, text) => {
    await page
      .locator(".quest-progress span")
      .nth(index)
      .filter({ hasText: text })
      .waitFor();
  };
  // Deliver control messages before moving both clocks to the next user action.
  const control = async (name, running) => {
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/account/game") &&
        r.request().postDataJSON().running === running,
    );
    await click(name);
    await response;
  };
  const fast = (minutes) => page.clock.fastForward(minutes * 60000);
  await click("Таймер Pomodoro");
  await click("Настройки Pomodoro");
  for (const phase of ["work", "short", "long"])
    await page.locator('input[name="' + phase + '"]').fill("1");
  await click("Сохранить");
  await control("Старт", true);
  await fast(0.5);
  await control("Пауза", false);
  await fast(2);
  await control("Старт", true);
  await fast(0.5);
  await click("Задания за монетки");
  await waitProgress(1, "1 / 30");
  await fast(1);
  await fast(5);
  await waitProgress(7, "1 / 4");
  assert.equal(await page.locator(".coin-balance").textContent(), "50");
  await click("Таймер Pomodoro");
  await control("Пауза", false);
  await click("Задания за монетки");
  await waitProgress(1, "4 / 30");
  await fast(12);
  await waitProgress(1, "0 / 30");
  await waitProgress(7, "0 / 4");
  assert.equal(await page.locator(".coin-balance").textContent(), "50");
  await click("Таймер Pomodoro");
  await click("Сброс");
  await click("Настройки Pomodoro");
  await click("Сбросить настройки");
  await click("Сохранить");
  await control("Старт", true);
  await fast(12);
  await click("Задания за монетки");
  for (const [index, target] of [
    [1, 30],
    [2, 60],
    [5, 180],
    [6, 360],
  ])
    await waitProgress(index, "12 / " + target);
  // Interrupt a report and reload before its acknowledgement. The same
  // checkpoint may reach SQLite twice, but no seconds can disappear or repeat.
  offline = true;
  await fast(0.5);
  await page.reload();
  offline = false;
  await click("Таймер Pomodoro");
  assert.equal(await page.getByRole("timer").textContent(), "12:30");
  await fast(5);
  await control("Старт", true);
  await fast(12.5);
  await click("Задания за монетки");
  for (const [index, target] of [
    [1, 30],
    [2, 60],
    [5, 180],
    [6, 360],
  ])
    await waitProgress(index, "25 / " + target);
  await fast(5);
  await click("Таймер Pomodoro");
  await page.reload();
  await click("Таймер Pomodoro");
  await page.getByText("Раунд 2 из 4", { exact: true }).waitFor();
  await control("Старт", true);
  await fast(85);
  await click("Задания за монетки");
  await waitProgress(7, "1 / 4");
  await waitProgress(5, "100 / 180");
  assert.equal(await page.locator(".coin-balance").textContent(), "160");
  assert.deepEqual(errors, []);
  console.log(
    "Pomodoro → SQLite → rewards with a pause, breaks, a full cycle and Monday midnight: PASS",
  );
} finally {
  await browser.close();
  db.close();
}
