import { usePlannerFixture } from "./planner-session.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("work", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1272, height: 619 },
    timezoneId: "UTC",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date("2026-12-08T10:00:00Z") });
  await usePlannerFixture(page);
  await page.goto(process.env.APP_URL ?? "http://localhost:5173");
  const today = "Сегодняшняя задача";
  const future =
    "Длинное название задачи на другой день для проверки календаря и полного текста";
  await page.evaluate(
    ({ today, future }) => {
      const tasks = [today, future].map((title, i) => ({
        id: String(i),
        title,
        planned_date: i ? "2026-12-09" : "2026-12-08",
        deadline: null,
        estimated_minutes: null,
        actual_minutes: 0,
        category: "",
        priority: "low",
        completed: false,
        schedule_blocks: [],
      }));
      localStorage.setItem(
        "account.planner-test.study-planner.tasks.v2",
        JSON.stringify({ version: 2, tasks }),
      );
    },
    { today, future },
  );
  await page.reload();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const timer = page.getByRole("timer");
  const dial = page.locator(".pom-dial");
  const marker = page.locator(".pom-marker");
  await button("Таймер Pomodoro").click();
  assert.equal(await timer.innerText(), "25:00");
  await button("Настройки Pomodoro").click();
  for (const [phase, initial] of [
    ["work", "25"],
    ["short", "5"],
    ["long", "15"],
  ]) {
    const input = page.locator(`input[name="${phase}"]`);
    assert.equal(await input.inputValue(), initial);
    await input.fill(phase === "long" ? "2" : "1");
  }
  await button("Сохранить").click();
  assert.equal(await timer.innerText(), "01:00");
  await page.reload();
  await button("Таймер Pomodoro").click();
  assert.equal(await timer.innerText(), "01:00");
  await button("Выбрать задачу").click();
  assert.equal(await button(future).count(), 0);
  await button(today).click();
  await button("Старт").click();
  const initialPosition = await marker.boundingBox();
  await page.clock.fastForward(15000);
  await button("Пауза").click();
  const paused = await timer.innerText();
  const pausedPosition = await marker.boundingBox();
  assert.notDeepEqual(initialPosition, pausedPosition);
  await page.clock.fastForward(120000);
  assert.equal(await timer.innerText(), paused);
  assert.deepEqual(await marker.boundingBox(), pausedPosition);
  await page.screenshot({ path: "work/pomodoro-paused.png" });
  await button("Старт").click();
  await button("Календарь").click();
  await page.clock.fastForward(45200);
  await button("Таймер Pomodoro").click();
  assert.equal(await dial.getAttribute("data-phase"), "short");
  assert.match(await marker.locator("img").getAttribute("src"), /tea/);
  for (let round = 2; round <= 4; round++) {
    await page.clock.fastForward(60000);
    assert.equal(await dial.getAttribute("data-phase"), "work");
    await page.getByText(`Раунд ${round} из 4`, { exact: true }).waitFor();
    await page.clock.fastForward(60000);
    assert.equal(
      await dial.getAttribute("data-phase"),
      round === 4 ? "long" : "short",
    );
  }
  assert.match(await marker.locator("img").getAttribute("src"), /sofa/);
  await page.clock.fastForward(120000);
  assert.equal(await dial.getAttribute("data-phase"), "work");
  await page.getByText("Раунд 1 из 4", { exact: true }).waitFor();
  await button("Сброс").click();
  assert.equal(await timer.innerText(), "01:00");
  await button("Старт").waitFor();
  for (const width of [1272, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 619 });
    await button("Настройки Pomodoro").click();
    const settings = await page.getByRole("dialog").boundingBox();
    const frame = await page.locator(".pom-frame").boundingBox();
    assert(
      settings.x >= frame.x &&
        settings.y >= frame.y &&
        settings.x + settings.width <= frame.x + frame.width + 1,
    );
    await button("Закрыть окно").click();
    await button("Календарь").click();
    await button("Месяц").click();
    const cell = page.locator('td.fc-daygrid-day[data-date="2026-12-09"]');
    assert(
      await cell
        .locator(".fc-event-title")
        .evaluate(
          (e) =>
            getComputedStyle(e).textOverflow === "ellipsis" &&
            e.scrollWidth > e.clientWidth &&
            getComputedStyle(e).whiteSpace === "nowrap",
        ),
    );
    await cell.locator(".fc-daygrid-day-number").click();
    const schedule = page.getByRole("dialog", { name: "Расписание дня" });
    assert.equal(
      await schedule.getByText(future, { exact: true }).innerText(),
      future,
    );
    const box = await schedule.boundingBox();
    const area = await page.locator(".calendar-frame").boundingBox();
    assert(box.width / area.width < (width === 320 ? 1 : 0.76));
    assert(box.width / area.width > (width === 320 ? 0.9 : 0.68));
    assert(box.height / area.height < (width === 320 ? 1 : 0.76));
    await schedule.getByText(future, { exact: true }).click();
    await button("Начать работу").click();
    await button("Пауза").waitFor();
    assert.match(await marker.locator("img").getAttribute("src"), /tomato/);
    assert.equal(await button(`Выбрать задачу: ${future}`).innerText(), future);
    await page.clock.fastForward(60000);
    assert.equal(await dial.getAttribute("data-phase"), "short");
    assert(
      await page.evaluate(() =>
        JSON.parse(localStorage.getItem("account.planner-test.study-planner.tasks.v2")).tasks.every(
          (t) => !t.completed,
        ),
      ),
    );
    await button("Сброс").click();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Pomodoro: settings, pause, reset, four rounds, both breaks, calendar launch, responsive calendar and dialogs passed.",
  );
} finally {
  await browser.close();
}
