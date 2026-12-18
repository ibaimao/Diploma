import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const origin = process.env.APP_URL ?? "http://localhost:5173";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  throw new Error("Local test instances only");
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 768 },
  });
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const call = async (action, data) => {
    const url = origin + "/api/account/" + action;
    const result = await (data
      ? page.request.post(url, { headers: { origin }, data })
      : page.request.get(url));
    assert.equal(result.status(), 200, action);
    return result.json();
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const step = (id) => page.locator('[data-step="' + id + '"]').waitFor();
  const act = (id) =>
    page
      .locator('[data-guide="' + id + '"]')
      .first()
      .click();
  const item = (id) => page.locator('.pet-outfit [data-item="' + id + '"]');
  const password = crypto.randomUUID();
  await call("register", {
    login: "shop-" + password.slice(0, 10),
    password,
    repeat: password,
  });
  const { id } = (await call("session")).profile;
  await call("profile", {
    id,
    avatar: "cat",
    name: "Тест",
    planning_areas: [],
  });
  const state = () => call("game", { id, type: "state", zone: "UTC" });
  async function resume(from, delay = false) {
    await call("tutorial", { id, step: from });
    await page.goto(origin);
    await button("Продолжить обучение").waitFor();
    if (delay)
      await page.evaluate(() => {
        const fetchNow = window.fetch;
        const gate = new Promise((resolve) => {
          window.releaseGame = resolve;
        });
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith("/game")) await gate;
          return fetchNow(...args);
        };
      });
    await button("Продолжить обучение").click();
    await step(from);
  }
  async function finish() {
    await button("Начать планировать").click();
    await button("Добавить задачу").waitFor();
    assert.equal(
      await page.locator(".tutorial-tip,.purchase-dialog").count(),
      0,
    );
    await page.waitForFunction(
      async () =>
        (await (await fetch("/api/account/session")).json()).profile
          .tutorial === "done",
    );
  }
  const empty = await state();
  await resume("buy", true);
  assert.equal(await page.locator(".product").count(), 0);
  await page.evaluate(() => window.releaseGame());
  for (const slot of ["coat", "hat", "neck", "clothes", "room"]) {
    await act("category-" + slot);
    const product = page.locator('[data-base="false"]').first();
    const id = await product.getAttribute("data-product");
    await product.locator('[data-guide="try"]').click();
    await item(id).waitFor();
    await step("buy");
    await act("end-preview");
    await item(id).waitFor({ state: "detached" });
  }
  await button("Купить: Клубничная миска, 10 монет").click();
  await step("confirm");
  assert.match(await page.locator(".tour-heading").innerText(), /74\/76/);
  await page.setViewportSize({ width: 365, height: 730 });
  await button("Пропустить покупку").click();
  await finish();
  assert.deepEqual(await state(), empty);
  await resume("buy");
  await act("category-room");
  await button("Примерить: Лунная миска").click();
  await item("moon").waitFor();
  await button("Пропустить покупку").click();
  await finish();
  assert.deepEqual(await state(), empty);
  await item("moon").waitFor({ state: "detached" });
  await resume("try");
  await act("category-room");
  await button("Примерить: Клубничная миска").click();
  await step("cancel");
  await item("strawberry").waitFor();
  await act("end-preview");
  await step("buy");
  await button("Купить: Лунная миска, 40 монет").click();
  await step("confirm");
  await button("Да").click();
  await step("buy");
  await page.locator(".game-error").waitFor();
  assert.deepEqual(await state(), empty);
  await button("Купить: Клубничная миска, 10 монет").click();
  await step("confirm");
  await button("Да").click();
  await step("owned");
  await item("strawberry").waitFor();
  await button("Далее").click();
  await step("remove");
  await button("Выбрать: Стандартная миска").click();
  await button("Выбрано: Стандартная миска").waitFor();
  await item("strawberry").waitFor({ state: "detached" });
  await button("Выбрать: Клубничная миска").click();
  await item("strawberry").waitFor();
  await button("Далее").click();
  await finish();
  await page.reload();
  await item("strawberry").waitFor();
  const saved = await state();
  assert.deepEqual(saved.inventory, ["strawberry"]);
  assert.equal(saved.equipped.room, "strawberry");
  assert.equal(saved.balance, 15);
  assert.deepEqual(errors, []);
  console.log(
    "Slow catalogue, five previews, skip at 73 and 74 with empty inventory, insufficient funds, bowl purchase, remove and re-equip: PASS",
  );
} finally {
  await browser.close();
}
