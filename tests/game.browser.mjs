import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const origin = process.env.APP_URL ?? "http://localhost:5173";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  throw new Error("Run game tests against an isolated local stack.");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 800 },
    timezoneId: "Asia/Kathmandu",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  const api = (endpoint, data) =>
    context.request.post(origin + "/api/account/" + endpoint, {
      headers: { origin },
      data,
    });
  const login = "Кот" + crypto.randomUUID().slice(0, 12);
  const password = crypto.randomUUID();
  assert.equal(
    (await api("register", { login, password, repeat: password })).status(),
    200,
  );
  const {
    profile: { id },
  } = await (await context.request.get(origin + "/api/account/session")).json();
  assert.equal(
    (
      await api("profile", {
        id,
        name: "Алиса",
        avatar: "cat",
        planning_areas: [],
      })
    ).status(),
    200,
  );
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  const game = async (type = "state", extra = {}) => {
    const r = await api("game", { id, zone: "Asia/Kathmandu", type, ...extra });
    assert.equal(r.status(), 200);
    return r.json();
  };
  await mkdir("work", { recursive: true });
  await page.goto(origin);
  await click("Добавить задачу");
  await page.locator("[name=title]").fill("Повторить тему");
  await click("Сохранить");
  await click("Открыть: Повторить тему");
  await click("Редактировать");
  await page.locator("[name=title]").fill("Повторить главу");
  await click("Сохранить");
  await click("Задания за монетки");
  await page.locator(".quest.is-complete").waitFor();
  assert.equal(await page.locator(".quest").count(), 8);
  assert.equal(
    await page.locator(".quest-progress span").nth(4).textContent(),
    "1 / 7",
  );
  assert.equal(await page.locator(".coin-balance").textContent(), "10");
  await page.screenshot({ path: "work/rewards.png" });
  await click("Магазин предметов");
  for (const [width, height] of [
    [1366, 800],
    [320, 640],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const dimensions = await page
      .locator(".product")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect()),
      );
    assert.equal(dimensions.length, 6);
    assert(
      dimensions.every(
        (d) =>
          Math.abs(d.width - dimensions[0].width) < 1 &&
          Math.abs(d.height - dimensions[0].height) < 1,
      ),
    );
    assert.equal(dimensions[0].top, dimensions[2].top);
    assert(dimensions[3].top > dimensions[0].top);
    assert(
      await page
        .locator(".shop")
        .evaluate((node) => node.scrollWidth <= node.clientWidth),
    );
    assert(
      await page
        .locator(".tasks-header")
        .evaluate((node) => node.scrollWidth <= node.clientWidth),
    );
    await page.screenshot({ path: "work/shop-" + width + ".png" });
  }
  for (const category of [
    "Головные уборы",
    "Ошейники и украшения",
    "Одежда",
    "Предметы комнаты",
    "Окрасы питомца",
  ]) {
    await click(category);
    assert.equal(await page.locator(".product-preview svg").count(), 6);
    assert(
      await page
        .locator(".product-preview svg")
        .evaluateAll((nodes) =>
          nodes.every((node) => node.getBBox().width > 0),
        ),
    );
  }
  await click("Примерить: Полосатый окрас");
  await page.locator('[data-item="tabby"]').waitFor();
  assert.deepEqual((await game()).equipped, {});
  await click("Завершить примерку");
  assert.equal(await page.locator(".pet-outfit").count(), 0);
  await click("Купить: Полосатый окрас, 120 монет");
  await click("Да");
  await page.getByText("Недостаточно монет", { exact: false }).waitFor();
  assert.equal((await game()).balance, 10);
  await click("Головные уборы");
  await click("Примерить: Шапка Санты");
  await page.locator('[data-item="santa"]').waitFor();
  await click("Купить: Шапка Санты, 10 монет");
  assert.equal(
    await page.getByRole("dialog").locator("h2").textContent(),
    "Купить «Шапка Санты» за 10 монет?",
  );
  await click("Нет");
  assert.equal((await game()).balance, 10);
  await click("Купить: Шапка Санты, 10 монет");
  await click("Да");
  await btn("Выбрано: Шапка Санты").waitFor();
  assert.equal(await page.locator(".coin-balance").textContent(), "0");
  await click("Примерить: Голубая шапка");
  await page.locator('[data-item="sky"]').waitFor();
  await click("Завершить примерку");
  await page.locator('[data-item="santa"]').waitFor();
  for (const [category, item, art] of [
    ["Ошейники и украшения", "Кулон с сердцем", "heart"],
    ["Одежда", "Мятный свитер", "mint"],
    ["Предметы комнаты", "Лунная миска", "moon"],
  ]) {
    await click(category);
    await click("Примерить: " + item);
    await page.locator('[data-item="' + art + '"]').waitFor();
    assert.equal(await page.locator(".pet-outfit [data-item]").count(), 2);
  }
  await click("Календарь");
  assert.equal(await page.locator(".pet-outfit [data-item]").count(), 1);
  assert.equal(await page.locator(".coin-balance").count(), 0);
  await click("Добавить событие");
  const title = page.locator("input[name=title]");
  const text = "Я".repeat(120);
  await title.fill(text);
  await title.press("End");
  await page.keyboard.type("x");
  assert.equal(await title.inputValue(), text);
  await page.getByText("Максимальная длина — 120 символов.").waitFor();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text + "лишнее"),
    text,
  );
  await title.fill("");
  await title.press("Control+v");
  assert.equal(await title.inputValue(), text);
  await click("Сохранить");
  await page.locator("dialog").waitFor({ state: "detached" });
  await click("Аккаунт");
  await click("Выйти");
  await page.locator("[name=login]").fill(login);
  await page.locator("[name=password]").fill(password);
  await click("Войти");
  await page.locator('[data-item="santa"]').waitFor();
  for (let i = 0; i < 6; i++)
    await game("create", { task: crypto.randomUUID() });
  await click("Магазин предметов");
  await click("Головные уборы");
  await click("Купить: Голубая шапка, 30 монет");
  await click("Да");
  await btn("Выбрано: Голубая шапка").waitFor();
  await click("Выбрать: Шапка Санты");
  await btn("Выбрано: Шапка Санты").waitFor();
  assert.equal(await page.locator(".coin-balance").textContent(), "40");
  await page.reload();
  await page.locator('[data-item="santa"]').waitFor();
  await click("Задания за монетки");
  await page.locator(".quest.is-complete").nth(1).waitFor();
  assert.equal(await page.locator(".coin-balance").textContent(), "40");
  assert.deepEqual(errors, []);
  console.log(
    "Game: creation/edit, real sessions, store, previews, purchases, inventory, 120-character event input and paste passed.",
  );
} finally {
  await browser.close();
}
