import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { openLocalAccounts } from "../server/sqlite-accounts.ts";

const origin = "http://localhost:5173";
const password = "тестовый-пароль";
const registerData = { login: "КотЁ", password, repeat: password };

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "diploma-sqlite-"));
  const file = join(dir, "planner.sqlite");
  let accounts = openLocalAccounts(file);
  t.after(() => {
    accounts.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    file,
    reopen() {
      accounts.close();
      accounts = openLocalAccounts(file);
    },
    call(action, data = {}, { cookie = "", ip = "::1", from = origin } = {}) {
      const get = action === "session";
      return accounts.respond(
        new Request(origin + "/api/account/" + action, {
          method: get ? "GET" : "POST",
          headers: {
            origin: from,
            "content-type": "application/json",
            cookie,
            "cf-connecting-ip": ip,
          },
          body: get ? undefined : JSON.stringify(data),
        }),
        action,
      );
    },
  };
}

test("SQLite accounts and sessions survive reopening, with isolated profile writes", async (t) => {
  const { call, file, reopen } = fixture(t);
  assert.equal(
    (await call("register", registerData, { from: "https://example.invalid" }))
      .status,
    403,
  );
  const registered = await call("register", registerData);
  assert.equal(registered.status, 200);
  const setCookie = registered.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly; Secure; SameSite=Lax/);
  const cookie = setCookie.split(";")[0];
  const session = { cookie };
  const { profile } = await (await call("session", {}, session)).json();
  assert.equal(profile.login, registerData.login);
  assert.equal(profile.avatar, null);
  assert.deepEqual(Object.keys(profile).sort(), [
    "avatar",
    "display_name",
    "goal",
    "id",
    "login",
  ]);
  assert.equal(
    (await call("register", { ...registerData, login: "кОтё" })).status,
    409,
  );

  const alice = { id: profile.id, name: "Алиса", avatar: "cat" };
  const secondResponse = await call("register", {
    ...registerData,
    login: "Лиса",
  });
  const second = {
    cookie: secondResponse.headers.get("set-cookie").split(";")[0],
  };
  assert.equal((await call("profile", alice, second)).status, 409);
  assert.equal((await call("profile", alice, session)).status, 200);
  reopen();
  assert.equal(
    (await (await call("session", {}, session)).json()).profile.display_name,
    "Алиса",
  );
  assert.equal(
    (await (await call("session", {}, second)).json()).profile.display_name,
    "Лиса",
  );
  await call("logout", {}, session);
  assert.deepEqual(await (await call("session", {}, session)).json(), {
    profile: null,
  });
  assert.equal((await call("login", { login: "КОТЁ", password })).status, 200);
  assert.ok(!readFileSync(file).includes(Buffer.from(password)));
  assert.ok(!readFileSync(file).includes(Buffer.from(cookie.split("=")[1])));
});

test("SQLite limits sign-in failures per login and independently per IP", async (t) => {
  const { call, file } = fixture(t);
  await call("register", registerData);
  for (let i = 0; i < 5; i++) {
    assert.equal(
      (await call("login", { login: "котё", password: "неверно" })).status,
      401,
    );
  }
  assert.equal(
    (await call("login", registerData, { ip: "127.0.0.1" })).status,
    429,
  );
  for (let i = 0; i < 20; i++) {
    assert.equal(
      (await call("login", { login: "другой" + i, password: "неверно" }))
        .status,
      401,
    );
  }
  assert.equal((await call("login", { login: "новый", password })).status, 429);
  const db = new DatabaseSync(file);
  db.exec("UPDATE login_attempts SET attempted_at = 0");
  db.close();
  assert.equal((await call("login", registerData)).status, 200);
});
