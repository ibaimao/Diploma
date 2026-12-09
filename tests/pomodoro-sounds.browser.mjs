import { usePlannerFixture } from "./planner-session.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
});
try {
  for (const width of [1272, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 320 ? 640 : 619 },
    });
    // Record real playback promises; a missing asset or a rejected play must fail.
    await page.addInitScript(() => {
      window.cues = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const url = this.src;
        const playback = play.call(this);
        window.cues.push(playback.then(() => new URL(url).pathname));
        return playback;
      };
    });
    await page.clock.install({ time: new Date("2026-12-08T10:00:00Z") });
    await page.clock.pauseAt(new Date("2026-12-08T10:00:01Z"));
    await usePlannerFixture(page);
    await page.goto(process.env.APP_URL ?? "http://localhost:5173");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Таймер Pomodoro").click();
    await button("Настройки Pomodoro").click();
    for (const input of await page.locator(".pom-form input").all()) await input.fill("1");
    await button("Сохранить").click();

    const expected = [];
    async function checkAudio() {
      const urls = await page.evaluate(() => Promise.all(window.cues));
      assert.deepEqual(urls.map((url) => /\/(work|rest)(?:-[\w-]+)?\.mp3$/.exec(url)?.[1]), expected);
    }
    async function checkButtons() {
      const result = await page.locator(".pom-marker").evaluate((marker) => {
        const icon = marker.getBoundingClientRect();
        const controls = [...document.querySelectorAll(".pom-actions button")];
        return icon.width >= 38 && controls.every((control) => {
          const box = control.getBoundingClientRect();
          const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return box.top >= icon.bottom + 4 && box.bottom <= innerHeight &&
            target && control.contains(target);
        });
      });
      assert.ok(result, `marker clearance and button hit targets at ${width}px`);
    }

    await checkAudio();
    await button("Старт").click();
    for (const phase of ["work", "short", "work", "short", "work", "short", "work", "long", "work"]) {
      assert.equal(await page.locator(".pom-dial").getAttribute("data-phase"), phase);
      expected.push(phase === "work" ? "work" : "rest");
      await checkAudio();
      for (let quarter = 0; quarter < 4; quarter++) {
        await checkButtons();
        if (quarter === 2) {
          // Closest approach to both controls, including the paused Start button.
          await button("Пауза").click();
          await page.clock.fastForward(1000);
          await checkButtons();
          await button("Старт").click();
          await checkAudio();
        }
        if (quarter < 3 || expected.length < 9) await page.clock.fastForward(15_000);
      }
    }
    await button("Сброс").click();
    await checkAudio();
    await button("Старт").click();
    expected.push("work");
    await checkAudio();
    await page.close();
  }
  console.log("Pomodoro audio playback, automatic transitions, silent resume and orbit clearance at 1272px and 320px: PASS");
} finally {
  await browser.close();
}
