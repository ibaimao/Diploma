// Integration with a local Pages server, Supabase Auth/PostgREST and Mailpit.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";

const origin = process.env.APP_URL ?? "http://localhost:8788";
const mail = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
for (const address of [origin, mail]) {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname))
    throw new Error("Run account fixtures on a local test stack.");
}
const uid = randomBytes(6).toString("hex");
const password = randomBytes(16).toString("hex");
const replacement = randomBytes(18).toString("hex");
async function getCode(email, subject) {
  for (let n = 0; n < 40; n++) {
    const list = await (
      await fetch(mail + "/api/v1/messages?limit=100")
    ).json();
    const found = list.messages.find(
      (m) =>
        m.To.some((to) => to.Address.toLowerCase() === email) &&
        m.Subject.includes(subject),
    );
    if (found) {
      const letter = await (
        await fetch(mail + "/api/v1/message/" + found.ID)
      ).json();
      const code = letter.HTML?.match(/<strong>(\d{6})<\/strong>/)?.[1];
      assert.ok(
        code,
        "Mail must contain the six-digit code from the configured template",
      );
      return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("No matching letter in Mailpit");
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 740 },
  });
  const page = await context.newPage();
  const label = (name) =>
    page.locator("form").getByLabel(name, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) =>
    page.getByRole("heading", { name, exact: true }).waitFor();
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
  const loginA = "Лиса" + uid,
    emailA = "fox" + uid + "@example.test";
  const loginB = "Кот" + uid,
    emailB = "cat" + uid + "@example.test";
  await page.goto(origin);
  await heading("Регистрация");
  await page.evaluate(() => {
    for (const key of [
      "study-planner.tasks.v2",
      "study-planner.events.v1",
      "study-planner.pomodoro.minutes",
    ])
      localStorage.setItem(key, "legacy-fixture");
  });
  async function register(handle, email) {
    await label("Логин").fill(handle);
    await label("Электронная почта").fill(email);
    await label("Пароль").fill(password);
    await label("Повторить пароль").fill(password);
    await button("Создать аккаунт").click();
    await heading("Подтверждение почты");
    assert.equal(
      (await call("login", { login: handle, password })).status,
      403,
      "Unconfirmed email",
    );
    await label("Код из письма").fill(await getCode(email, "Подтвердите"));
    await button("Подтвердить почту").click();
    await heading("Ваш профиль");
  }
  async function signIn(handle, secret) {
    await label("Логин").fill(handle);
    await label("Пароль").fill(secret);
    await button("Войти").click();
  }
  const menu = () => button("Аккаунт").click();
  async function logout() {
    await menu();
    await button("Выйти").click();
    await heading("Вход");
  }

  await register(loginA, emailA);
  const first = await session();
  assert.equal(first.display_name, loginA);
  assert.equal(first.avatar, null);
  await button("Заполнить позже").click();
  await logout();
  await signIn(loginA.toLowerCase(), password);
  await heading("Ваш профиль");
  await page.getByRole("radio", { name: "Лиса" }).check();
  await label("Имя").fill("Алиса");
  await button("Сохранить профиль").click();
  await button("Аккаунт").waitFor();
  assert.equal((await session()).goal, null);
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
  await button("Выйти").click();
  await heading("Вход");
  await button("Создать аккаунт").click();
  await register(loginB, emailB);
  await page.getByRole("radio", { name: "Кот" }).check();
  await page.locator("select[name=goal]").selectOption("study");
  await button("Сохранить профиль").click();
  await button("Аккаунт").waitFor();
  const second = await session();
  assert.notEqual(second.id, first.id);
  assert.equal(second.goal, "study");
  assert.equal(await button("Открыть: Личная задача Алисы").count(), 0);
  assert.equal(
    (
      await call("register", {
        login: loginA.toUpperCase(),
        email: emailB,
        password,
      })
    ).status,
    409,
  );
  await logout();
  await button("Забыли пароль?").click();
  await label("Электронная почта").fill(emailA);
  await button("Получить код").click();
  await heading("Новый пароль");
  await label("Код из письма").fill(await getCode(emailA, "Восстановление"));
  await label("Новый пароль").fill(replacement);
  await label("Повторить пароль").fill(replacement);
  await button("Сохранить пароль").click();
  await heading("Вход");
  assert.equal((await call("login", { login: loginA, password })).status, 401);
  await signIn(loginA.toUpperCase(), replacement);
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
        goal: "",
      })
    ).status,
    409,
  );
  await context.clearCookies({ name: "__Host-planner-access" });
  assert.equal(
    (await session()).id,
    first.id,
    "Refresh cookie restores the same account",
  );
  await menu();
  await button("Изменить профиль").click();
  await label("Имя").fill("Алиса Лиса");
  await button("Сохранить профиль").click();
  await button("Аккаунт").waitFor();
  assert.equal((await session()).display_name, "Алиса Лиса");
  const device = await browser.newContext();
  try {
    const signedIn = await device.request.post(origin + "/api/account/login", {
      headers: { origin },
      data: { login: loginA, password: replacement },
    });
    assert.equal(signedIn.status(), 200);
    const otherPage = await device.newPage();
    await otherPage.goto(origin);
    await otherPage.getByRole("button", { name: "Аккаунт" }).click();
    await otherPage.getByText("Алиса Лиса", { exact: true }).waitFor();
    assert.equal(
      await otherPage.getByText("Личная задача Алисы", { exact: true }).count(),
      0,
    );
  } finally {
    await device.close();
  }

  if (process.env.TEST_SUPABASE_ANON_KEY) {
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
        (await call("login", { login: loginB, password: replacement })).status,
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
      (await native(emailA, replacement, key)).ok,
      true,
      "Independent account",
    );
  }
  console.log(
    "Account flow passed: email confirmation, recovery, profiles, isolated local plans, account menu at 1280/320px.",
  );
} finally {
  await browser.close();
}
