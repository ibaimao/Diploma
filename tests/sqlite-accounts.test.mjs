import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { openLocalAccounts } from "../server/sqlite-accounts.ts";

const origin = "http://localhost:5173";
const password = "тестовый-пароль";
const registerData = { login: "КотЁ", password, repeat: password };

function fixture(t, seed = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), "diploma-sqlite-"));
  const file = join(dir, "planner.sqlite");
  seed(file);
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
    "id",
    "login",
    "planning_areas",
  ]);
  assert.deepEqual(profile.planning_areas, []);
  assert.equal(
    (await call("register", { ...registerData, login: "кОтё" })).status,
    409,
  );

  const alice = {
    id: profile.id,
    name: "Алиса",
    avatar: "cat",
    planning_areas: ["study", "daily"],
  };
  const secondResponse = await call("register", {
    ...registerData,
    login: "Лиса",
  });
  const second = {
    cookie: secondResponse.headers.get("set-cookie").split(";")[0],
  };
  assert.equal((await call("profile", alice, second)).status, 409);
  for (const invalid of ["study", ["study", "study"], ["other"], [null]]) {
    assert.equal(
      (await call("profile", { ...alice, planning_areas: invalid }, session))
        .status,
      400,
    );
  }
  assert.equal((await call("profile", alice, session)).status, 200);
  reopen();
  assert.equal(
    (await (await call("session", {}, session)).json()).profile.display_name,
    "Алиса",
  );
  assert.deepEqual(
    (await (await call("session", {}, session)).json()).profile.planning_areas,
    alice.planning_areas,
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

test("SQLite upgrades old profiles once and preserves both selected and empty areas", async (t) => {
  const { call, reopen } = fixture(t, (file) => {
    const db = new DatabaseSync(file);
    db.exec(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY, login TEXT NOT NULL, normalized_login TEXT NOT NULL UNIQUE,
        password_salt BLOB NOT NULL, password_hash BLOB NOT NULL,
        display_name TEXT NOT NULL, avatar TEXT, goal TEXT
      );
    `);
    const salt = Buffer.alloc(16, 7);
    const hash = scryptSync(password, salt, 64);
    const insert = db.prepare(
      "INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, 'cat', ?)",
    );
    insert.run("old-1", "Кот", "кот", salt, hash, "Кот", "work");
    insert.run("old-2", "Лиса", "лиса", salt, hash, "Лиса", null);
    db.close();
  });

  for (const [login, expected] of [
    ["Кот", ["work"]],
    ["Лиса", []],
  ]) {
    const response = await call("login", { login, password });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie").split(";")[0];
    const { profile } = await (await call("session", {}, { cookie })).json();
    assert.deepEqual(profile.planning_areas, expected);
    assert.equal(
      (
        await call(
          "profile",
          {
            id: profile.id,
            name: login,
            avatar: "cat",
            planning_areas: ["study", "daily"],
          },
          { cookie },
        )
      ).status,
      200,
    );
    reopen();
    const reopened = await (await call("session", {}, { cookie })).json();
    assert.deepEqual(reopened.profile.planning_areas, ["study", "daily"]);
  }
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
