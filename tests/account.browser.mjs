// Browser account flows shared by the SQLite and Supabase backends.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";

const origin = process.env.APP_URL ?? "http://localhost:8788";
const localSQLite = process.env.TEST_LOCAL_ACCOUNTS === "1";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  throw new Error("Run account fixtures on a local test stack.");
const uid = randomBytes(6).toString("hex");
const password = randomBytes(16).toString("hex");
const wrongPassword = randomBytes(18).toString("hex");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 740 },
  });
  await context.addInitScript(() => {
    window.plannerMounts = 0;
    new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (
            node instanceof Element &&
            (node.matches(".pet-room, .navigation") ||
              node.querySelector(".pet-room, .navigation"))
          ) {
            window.plannerMounts++;
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await context.newPage();
  const label = (name) =>
    page.locator("form").getByLabel(name, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) =>
    page.getByRole("heading", { name, exact: true }).waitFor();
  const screenLink = (name) => page.getByRole("link", { name, exact: true });
  async function areasHidden() {
    assert.equal(
      await page
        .getByText(
          /Сферы планирования|Можно выбрать несколько вариантов|Учёба|Работа|Повседневная жизнь/,
        )
        .count(),
      0,
    );
  }
  async function centeredWithoutPlanner() {
    assert.equal(await page.locator(".pet-room, .navigation").count(), 0);
    assert.equal(await page.evaluate(() => window.plannerMounts), 0);
    const card = await page.locator(".account-card").boundingBox();
    const { width, height } = page.viewportSize();
    assert(Math.abs(card.x + card.width / 2 - width / 2) <= 1);
    assert(Math.abs(card.y + card.height / 2 - height / 2) <= 1);
    assert.equal(
      await page
        .locator(".account-layout")
        .evaluate((node) => getComputedStyle(node).backgroundColor),
      "rgb(206, 224, 245)",
    );
  }
  const call = async (action, values) => {
    const response = await context.request.post(
      origin + "/api/account/" + action,
      { headers: { origin }, data: values },
    );
    return { status: response.status(), data: await response.json() };
  };
  const session = async () =>
    (await (await context.request.get(origin + "/api/account/session")).json())
      .profile;
  const loginA = "Лиса" + uid;
  const loginB = "Кот" + uid;
  async function authIdentifier(login) {
    const token = (await context.cookies()).find(
      (c) => c.name === "__Host-planner-access",
    ).value;
    const { email, role, user_metadata } = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url"),
    );
    assert.equal(role, "authenticated");
    assert.equal(user_metadata.login, login);
    assert.match(email, /^[0-9a-f-]{36}@planner\.invalid$/);
    return email;
  }
  let resumeSession;
  const waitForSession = new Promise((resolve) => {
    resumeSession = resolve;
  });
  await page.route("**/api/account/session", async (route) => {
    await waitForSession;
    await route.continue();
  });
  await page.goto(origin);
  await page.getByRole("status").getByText("Открываем планировщик…").waitFor();
  await centeredWithoutPlanner();
  resumeSession();
  await heading("Регистрация");
  await centeredWithoutPlanner();
  await screenLink("Уже есть аккаунт? Войти").click();
  await heading("Вход");
  assert.equal(new URL(page.url()).hash, "#login");
  await centeredWithoutPlanner();
  await page.setViewportSize({ width: 390, height: 844 });
  await centeredWithoutPlanner();
  await page.goBack();
  await heading("Регистрация");
  await centeredWithoutPlanner();
  await page.setViewportSize({ width: 1280, height: 740 });
  await page.evaluate(() => {
    for (const key of [
      "study-planner.tasks.v2",
      "study-planner.events.v1",
      "study-planner.pomodoro.minutes",
    ])
      localStorage.setItem(key, "legacy-fixture");
  });
  async function fieldNames() {
    return page
      .locator("form input")
      .evaluateAll((inputs) => inputs.map((input) => input.name));
  }
  async function register(handle) {
    assert.deepEqual(await fieldNames(), ["login", "password", "repeat"]);
    await label("Логин").fill(handle);
    await label("Пароль").fill(password);
    await label("Повторить пароль").fill(wrongPassword);
    await button("Создать аккаунт").click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Пароли должны совпадать." })
      .waitFor();
    await label("Повторить пароль").fill(password);
    await button("Создать аккаунт").click();
    await heading("Ваш профиль");
  }
  async function signIn(handle, secret) {
    assert.deepEqual(await fieldNames(), ["login", "password"]);
    await label("Логин").fill(handle);
    await label("Пароль").fill(secret);
    await button("Войти").click();
  }
  const menu = () => button("Аккаунт").click();
  async function logout() {
    await button("Аккаунт").waitFor();
    await page.evaluate(() => {
      window.plannerMounts = 0;
    });
    await menu();
    await button("Выйти").click();
    await heading("Вход");
    await centeredWithoutPlanner();
  }

  for (const retired of ["recover", "reset", "resend", "confirm"])
    assert.equal((await call(retired, {})).status, 404);
  assert.equal(
    (await call("register", { login: loginA, password, repeat: wrongPassword }))
      .status,
    400,
  );
  await register(loginA);
  await centeredWithoutPlanner();
  const emailA = localSQLite ? null : await authIdentifier(loginA);
  const first = await session();
  assert.equal(first.display_name, loginA);
  assert.equal(first.avatar, null);
  await areasHidden();
  await button("Заполнить позже").click();
  await logout();
  await signIn(loginA.toLowerCase(), password);
  await heading("Ваш профиль");
  await page.getByRole("radio", { name: "Лиса" }).check();
  await label("Имя").fill("Алиса");
  await button("Сохранить профиль").click();
  await button("Пропустить обучение").click();
  await button("Аккаунт").waitFor();
  assert.deepEqual((await session()).planning_areas, []);
  // Both RLS and the device namespace are exercised with a second account below.
  await button("Добавить задачу").click();
  await page.locator('input[name="title"]').fill("Личная задача Алисы");
  await button("Сохранить").click();
  await button("Открыть: Личная задача Алисы").waitFor();
  const wide = await button("Аккаунт").boundingBox();
  assert(wide.x < 140 && wide.y > 550);
  await menu();
  const wideMenu = await page
    .getByRole("region", { name: "Меню аккаунта" })
    .boundingBox();
  assert(wideMenu.y + wideMenu.height <= wide.y);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 640 });
  const small = await button("Аккаунт").boundingBox();
  assert(small.x < 24 && small.y < 24 && small.width >= 44);
  await menu();
  await page.getByText("Алиса", { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await page.keyboard.press("Escape");
  await logout();
  await screenLink("Создать аккаунт").click();
  await heading("Регистрация");
  assert.equal(new URL(page.url()).hash, "#register");
  await centeredWithoutPlanner();
  await register(loginB);
  await centeredWithoutPlanner();
  const emailB = localSQLite ? null : await authIdentifier(loginB);
  await page.getByRole("radio", { name: "Кот" }).check();
  await page.setViewportSize({ width: 390, height: 844 });
  await centeredWithoutPlanner();
  await areasHidden();
  await page.setViewportSize({ width: 320, height: 640 });
  await areasHidden();
  await button("Сохранить профиль").click();
  await button("Пропустить обучение").click();
  await button("Аккаунт").waitFor();
  const second = await session();
  assert.notEqual(second.id, first.id);
  assert.deepEqual(second.planning_areas, []);
  // Simulate a profile saved by the previous version of the planner.
  assert.equal(
    (
      await call("profile", {
        id: second.id,
        name: second.display_name,
        avatar: second.avatar,
        planning_areas: ["study", "daily"],
      })
    ).status,
    200,
  );
  assert.equal(await button("Открыть: Личная задача Алисы").count(), 0);
  await logout();
  await signIn(loginB, password);
  await button("Аккаунт").waitFor();
  await menu();
  await button("Изменить профиль").click();
  await heading("Ваш профиль");
  await areasHidden();
  await label("Имя").fill("Котик");
  await button("Сохранить профиль").click();
  await page.locator(".profile-overlay").waitFor({ state: "detached" });
  await button("Аккаунт").waitFor();
  assert.deepEqual((await session()).planning_areas, ["study", "daily"]);
  assert.equal(
    (
      await call("register", {
        login: loginA.toUpperCase(),
        repeat: password,
        password,
      })
    ).status,
    409,
  );
  await logout();
  assert.equal(
    (await call("login", { login: loginA, password: wrongPassword })).status,
    401,
  );
  await signIn(loginA.toUpperCase(), password);
  await button("Открыть: Личная задача Алисы").waitFor();
  assert.equal((await session()).display_name, "Алиса");
  assert.deepEqual(
    await page.evaluate(() =>
      [
        "study-planner.tasks.v2",
        "study-planner.events.v1",
        "study-planner.pomodoro.minutes",
      ].map((k) => localStorage.getItem(k)),
    ),
    Array(3).fill("legacy-fixture"),
  );

  assert.equal(
    (
      await call("profile", {
        id: second.id,
        name: "Чужой профиль",
        avatar: "fox",
        planning_areas: [],
      })
    ).status,
    409,
  );
  if (!localSQLite) {
    await context.clearCookies({ name: "__Host-planner-access" });
    assert.equal(
      (await session()).id,
      first.id,
      "Refresh cookie restores the same account",
    );
  }
  await menu();
  await button("Изменить профиль").click();
  await areasHidden();
  await label("Имя").fill("Алиса Лиса");
  await button("Сохранить профиль").click();
  await page.locator(".profile-overlay").waitFor({ state: "detached" });
  await button("Аккаунт").waitFor();
  assert.equal((await session()).display_name, "Алиса Лиса");
  const device = await browser.newContext();
  try {
    const signedIn = await device.request.post(origin + "/api/account/login", {
      headers: { origin },
      data: { login: loginA, password },
    });
    assert.equal(signedIn.status(), 200);
    const otherPage = await device.newPage();
    await otherPage.goto(origin);
    await otherPage.getByRole("button", { name: "Аккаунт" }).click();
    await otherPage.getByText("Алиса Лиса", { exact: true }).waitFor();
    assert.equal(
      await otherPage.getByText("Личная задача Алисы", { exact: true }).count(),
      1,
    );
  } finally {
    await device.close();
  }

  if (!localSQLite && process.env.TEST_SUPABASE_ANON_KEY) {
    const base = process.env.TEST_SUPABASE_URL ?? "http://127.0.0.1:54321";
    assert(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
    const key = process.env.TEST_SUPABASE_ANON_KEY;
    const jwt = (await context.cookies()).find(
      (c) => c.name === "__Host-planner-access",
    );
    assert(jwt?.httpOnly && jwt.secure);
    const headers = {
      apikey: key,
      Authorization: "Bearer " + jwt.value,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
    const rest = base + "/rest/v1/profiles?id=eq." + second.id;
    assert.deepEqual(await (await fetch(rest, { headers })).json(), []);
    assert.deepEqual(
      await (
        await fetch(rest, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ display_name: "Запрещено" }),
        })
      ).json(),
      [],
    );
    const recovery = await fetch(base + "/auth/v1/recover", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA }),
    });
    assert.equal(recovery.status, 429, "Supabase email delivery is disabled");
    const native = (email, secret, apiKey) =>
      fetch(base + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(apiKey ? { apikey: apiKey } : {}),
        },
        body: JSON.stringify({ email, password: secret }),
      });
    assert.equal(
      (await native(emailB, password)).status,
      401,
      "Native gateway requires an API key",
    );
    for (let i = 0; i < 5; i++)
      assert.equal(
        (await call("login", { login: loginB, password: wrongPassword }))
          .status,
        401,
      );
    assert.equal(
      (await call("login", { login: loginB.toUpperCase(), password })).status,
      429,
    );
    const locked = await native(emailB, password, key);
    assert.equal(locked.ok, false);
    assert.match((await locked.json()).msg, /planner_login_limit/);
    assert.equal(
      (await native(emailA, password, key)).ok,
      true,
      "Independent account",
    );
  }
  console.log(
    "Account flow passed: login-only registration, sign-in, profiles, synced plans and account isolation, account menu at 1280/320px.",
  );
} finally {
  await browser.close();
}
