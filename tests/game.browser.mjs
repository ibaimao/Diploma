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
  await click("Пропустить обучение");
  await page.locator(".room-illustration").waitFor();
  assert.equal(await page.locator(".pet-outfit").count(), 0);
  await click("Добавить задачу");
  await page.locator("[name=title]").fill("Повторить тему");
  await click("Сохранить");
  await click("Открыть: Повторить тему");
  await click("Редактировать");
  await page.locator("[name=title]").fill("Повторить главу");
  await click("Сохранить");
  await click("Задания за монетки");
  await page.locator(".quest.is-complete").waitFor();
  assert.equal(await page.locator(".quest").count(), 9);
  assert.equal(
    await page.locator(".quest-progress span").nth(4).textContent(),
    "1 / 7",
  );
  assert.equal(await page.locator(".coin-balance").textContent(), "30");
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
    assert.equal(dimensions.length, 7);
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
  for (const [category, count] of [
    ["Головные уборы", 6],
    ["Ошейники и украшения", 7],
    ["Одежда", 11],
    ["Предметы комнаты", 7],
    ["Окрасы питомца", 7],
  ]) {
    await click(category);
    assert.equal(await page.locator(".product-preview svg").count(), count);
    assert.equal(
      (await page.locator(".product").first().innerText()).trim(),
      "Выбрано",
    );
    if (count > 6)
      assert(
        await page
          .locator(".products")
          .evaluate((el) => el.scrollHeight > el.clientHeight),
      );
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
  assert.equal((await game()).balance, 30);
  await click("Головные уборы");
  assert.equal(await btn("Примерить: Голубая шапка").count(), 0);
  assert.equal(await btn("Примерить: Сиреневая шапка").count(), 0);
  assert.equal(await btn("Примерить: Ковбойская шляпа").count(), 0);
  await click("Примерить: Шапка Санты");
  await page.locator('[data-item="santa"]').waitFor();
  await click("Купить: Шапка Санты, 10 монет");
  assert.equal(
    await page.getByRole("dialog").locator("h2").textContent(),
    "Купить «Шапка Санты» за 10 монет?",
  );
  await click("Нет");
  assert.equal((await game()).balance, 30);
  await click("Купить: Шапка Санты, 10 монет");
  await click("Да");
  await btn("Выбрано: Шапка Санты").waitFor();
  assert.equal(await page.locator(".coin-balance").textContent(), "25");
  await click("Примерить: Красная шапка с помпоном");
  await page.locator('[data-item="pompom"]').waitFor();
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
  for (let i = 0; i < 6; i++) {
    await click("Добавить задачу");
    await page.locator("input[name=title]").fill("Пункт " + i);
    await click("Сохранить");
    await btn("Открыть: Пункт " + i).waitFor();
  }
  await page.waitForFunction(
    (id) => !sessionStorage.getItem("account." + id + ".plan.pending"),
    id,
  );
  await click("Магазин предметов");
  await click("Головные уборы");
  await click("Купить: Красная шапка с помпоном, 30 монет");
  await click("Да");
  await btn("Выбрано: Красная шапка с помпоном").waitFor();
  await click("Выбрать: Шапка Санты");
  await btn("Выбрано: Шапка Санты").waitFor();
  assert.equal(await page.locator(".coin-balance").textContent(), "65");
  await page.reload();
  await page.locator('[data-item="santa"]').waitFor();
  await click("Задания за монетки");
  await page.locator(".quest.is-complete").nth(1).waitFor();
  assert.equal(await page.locator(".coin-balance").textContent(), "65");
  const accessory = page
    .locator(".quest")
    .filter({ hasText: "Купить аксессуар для питомца" });
  assert.equal(
    await accessory.locator(".quest-progress span").textContent(),
    "1 / 1",
  );
  await click("Магазин предметов");
  await click("Ошейники и украшения");
  await click("Купить: Зелёный шарф, 40 монет");
  await click("Да");
  await btn("Выбрано: Зелёный шарф").waitFor();
  const worn = async () =>
    page
      .locator(".pet-outfit [data-item]")
      .evaluateAll((nodes) => nodes.map((el) => el.dataset.item));
  assert.deepEqual(await worn(), ["scarf", "santa"]);
  await click("Примерить: Без украшения");
  assert.deepEqual(await worn(), ["santa"]);
  await click("Завершить примерку");
  assert.deepEqual(await worn(), ["scarf", "santa"]);
  await click("Головные уборы");
  await click("Выбрать: Без головного убора");
  await btn("Выбрано: Без головного убора").waitFor();
  assert.deepEqual(await worn(), ["scarf"]);
  await page.reload();
  await page.locator('[data-item="scarf"]').waitFor();
  assert.deepEqual(await worn(), ["scarf"]);
  await click("Магазин предметов");
  await click("Головные уборы");
  await click("Выбрать: Красная шапка с помпоном");
  await btn("Выбрано: Красная шапка с помпоном").waitFor();
  assert.deepEqual(await worn(), ["scarf", "pompom"]);
  await click("Одежда");
  await click("Примерить: Плащ звездочёта");
  assert.deepEqual(await worn(), ["cape", "scarf", "pompom"]);
  await click("Завершить примерку");
  assert.equal((await game()).balance, 25);
  const known = await game();
  // Preview every slot over a saved outfit. Each free alternative affects only
  // its own slot, and thumbnails must scroll into reach on a small phone.
  for (const [category, name, base] of [
    ["hat", "Головные уборы", "Без головного убора"],
    ["neck", "Ошейники и украшения", "Без украшения"],
    ["clothes", "Одежда", "Без одежды"],
    ["room", "Предметы комнаты", "Стандартная миска"],
    ["coat", "Окрасы питомца", "Стандартный окрас"],
  ]) {
    await click(name);
    await click("Примерить: " + base);
    const keep = known.items
      .filter(
        (it) =>
          it.category !== category && known.equipped[it.category] === it.id,
      )
      .map((it) => it.id);
    assert.deepEqual((await worn()).sort(), keep.sort());
    await click("Завершить примерку");
    for (const item of known.items.filter((it) => it.category === category)) {
      await click("Примерить: " + item.name);
      assert.deepEqual((await worn()).sort(), [...keep, item.id].sort());
      if (category === "clothes") {
        const layer = page.locator('.pet-outfit [data-item="' + item.id + '"]');
        assert.equal(
          await btn("Примерить: " + item.name)
            .locator("svg")
            .innerHTML(),
          await layer.innerHTML(),
          item.name + " must match its thumbnail",
        );
        // Sample the coat between the cape panels, or both forelegs just
        // above the cuffs. Coordinates are relative to the original room.
        const points = {
          cape: [
            [225, 919],
            [410, 915],
            [482, 848],
          ],
          long: [
            [370, 1024],
            [460, 1005],
          ],
          short: [
            [370, 998],
            [460, 985],
          ],
        };
        const cut = ["mint", "snow", "overalls", "pajamas"].includes(item.art)
          ? "long"
          : ["sun", "marine", "rose", "winter"].includes(item.art)
            ? "short"
            : item.art;
        if (points[cut]) {
          const covered = await layer.evaluate((group, samples) => {
            const paths = Array.from(group.querySelectorAll("path")).filter(
              (p) => getComputedStyle(p).fill !== "none",
            );
            return samples.map(([x, y]) => {
              const point = new DOMPoint(x, y).matrixTransform(group.getCTM());
              return paths.some((p) =>
                p.isPointInFill(point.matrixTransform(p.getCTM().inverse())),
              );
            });
          }, points[cut]);
          assert.deepEqual(
            covered,
            cut === "cape" ? [true, false, true] : [true, true],
            item.name,
          );
        }
      }
      if (category === "hat") {
        const covered = await page
          .locator('.pet-outfit [data-item="' + item.id + '"]')
          .evaluate((group) => {
            // Sample the two eyes of the supplied illustration in room coordinates.
            const svg = group.ownerSVGElement;
            const eyePoints = [];
            for (const [x, y] of [
              [311, 683],
              [458, 634],
            ]) {
              for (let angle = 0; angle < 360; angle += 8) {
                const theta = (angle * Math.PI) / 180;
                eyePoints.push(
                  new DOMPoint(
                    x + 36 * Math.cos(theta),
                    y + 36 * Math.sin(theta),
                  ).matrixTransform(svg.getScreenCTM()),
                );
              }
            }
            return Array.from(
              group.querySelectorAll("path,ellipse,circle"),
            ).some((path) => {
              if (getComputedStyle(path).fill === "none") return false;
              const inv = path.getScreenCTM().inverse();
              return eyePoints.some((point) =>
                path.isPointInFill(point.matrixTransform(inv)),
              );
            });
          });
        assert.equal(covered, false, item.id + " must leave both eyes clear");
      }
    }
    await click("Завершить примерку");
    assert.deepEqual(await worn(), ["scarf", "pompom"]);
  }
  await click("Примерить: Серебристый окрас");
  for (const [width, height] of [
    [320, 600],
    [768, 950],
    [1600, 760],
  ]) {
    await page.setViewportSize({ width, height });
    const aligned = await page.evaluate(() => {
      const photo = document
        .querySelector(".room-illustration")
        .getBoundingClientRect();
      const svg = document.querySelector(".pet-outfit").getScreenCTM();
      return (
        Math.abs(photo.x - svg.e) < 1 &&
        Math.abs(photo.y - svg.f) < 1 &&
        Math.abs(photo.width - 958 * svg.a) < 1 &&
        Math.abs(photo.height - 1282 * svg.d) < 1
      );
    });
    assert(aligned);
    assert.deepEqual(await worn(), ["silver", "scarf", "pompom"]);
  }
  assert.deepEqual(await game(), known);
  assert.deepEqual(errors, []);
  console.log(
    "Game: creation/edit, real sessions, store, previews, purchases, inventory, 120-character event input and paste passed.",
  );
} finally {
  await browser.close();
}
