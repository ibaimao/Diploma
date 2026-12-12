import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { seedGame } from "../server/gameSeed.ts";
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

async function player(fixture, login = "Ученик") {
  const registered = await fixture.call("register", { ...registerData, login });
  const auth = { cookie: registered.headers.get("set-cookie").split(";")[0] };
  const {
    profile: { id },
  } = await (await fixture.call("session", {}, auth)).json();
  const request = (type, values = {}) =>
    fixture.call("game", { id, zone: "Asia/Kathmandu", type, ...values }, auth);
  async function game(type = "state", values = {}) {
    const res = await request(type, values);
    const result = await res.json();
    assert.equal(res.status, 200, JSON.stringify(result));
    return result;
  }
  return { game, id, request, auth };
}

const progress = (state, id) => state.quests.find((q) => q.id === id).progress;

test("Game transactions survive restarts, reject foreign accounts and never double-credit or double-charge", async (t) => {
  const db = fixture(t);
  const a = await player(db);
  const b = await player(db, "Студент");
  assert.equal((await db.call("game")).status, 401);
  assert.equal((await a.request("state", { id: b.id })).status, 409);
  assert.equal((await b.request("equip", { item: "santa" })).status, 403);
  assert.equal((await a.request("create", { task: "" })).status, 400);
  assert.equal((await b.request("reward", { amount: 10000 })).status, 400);
  assert.equal((await b.request("state", { zone: "foo" })).status, 400);
  const initial = await a.game();
  assert.equal(initial.balance, 0);
  assert.equal(initial.quests.length, 8);
  assert.deepEqual(
    initial.quests.map((q) => q.reward),
    [10, 20, 40, 50, 70, 100, 150, 200],
  );
  assert.equal(new Set(initial.items.map((i) => i.category)).size, 5);
  for (const category of ["hat", "coat", "neck", "clothes", "room"])
    assert(initial.items.filter((i) => i.category === category).length >= 3);
  const forged = await a.request("buy", {
    item: "santa",
    price: -20,
    balance: 500,
  });
  assert.equal(forged.status, 409);
  assert.equal((await forged.json()).error, "Недостаточно монет");
  await Promise.all([
    a.game("create", { task: "abc" }),
    a.game("create", { task: "abc" }),
  ]);
  const first = await a.game();
  assert.equal(first.balance, 10);
  assert.equal(progress(first, "week-tasks"), 1);
  assert.equal(first.quests[0].completed, true);
  await Promise.all([
    a.game("buy", { item: "santa", price: 0 }),
    a.game("buy", { item: "santa" }),
  ]);
  db.reopen();
  const after = await a.game();
  assert.equal(after.balance, 0);
  assert.deepEqual(after.inventory, ["santa"]);
  assert.deepEqual(after.equipped, { hat: "santa" });
  assert.deepEqual(await b.game(), initial);
  for (let i = 0; i < 6; i++) await a.game("create", { task: "t" + i });
  assert.equal((await a.game()).balance, 70);
  assert.equal((await a.game("buy", { item: "sky" })).balance, 40);
  const reused = await a.game("equip", { item: "santa" });
  assert.equal(reused.balance, 40);
  assert.deepEqual(reused.equipped, { hat: "santa" });
  assert.deepEqual((await a.game("remove", { category: "hat" })).equipped, {});
  const check = new DatabaseSync(db.file, { readOnly: true });
  try {
    const ops = check
      .prepare(
        "select amount from game_operations where account_id=? order by rowid",
      )
      .all(a.id);
    assert.deepEqual(
      ops.map((op) => op.amount),
      [10, -10, 70, -30],
    );
  } finally {
    check.close();
  }
});

test("Local midnight resets only daily goals, Monday resets weekly goals, and old IDs cannot count again", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-12T23:59:59+05:45"),
  });
  const db = fixture(t);
  const { game } = await player(db);
  await game("create", { task: "old" });
  t.mock.timers.tick(1000);
  let state = await game("create", { task: "old" });
  assert.equal(state.balance, 10);
  assert.equal(progress(state, "day-task"), 0);
  assert.equal(progress(state, "week-tasks"), 1);
  for (let i = 0; i < 7; i++)
    state = await game("create", { task: "sun-" + i });
  assert.equal(state.balance, 90);
  assert.equal(progress(state, "week-tasks"), 7);
  t.mock.timers.tick(86400000);
  db.reopen();
  state = await game();
  assert.equal(state.balance, 90);
  assert(state.quests.every((q) => !q.completed && q.progress === 0));
  for (let i = 0; i < 7; i++)
    state = await game("create", { task: "mon-" + i });
  assert.equal(state.balance, 170);
});

const minute = 60000;
const settings = { work: 25, short: 5, long: 15 };
function stopwatch(game, t, minutes = settings) {
  let seq = 0,
    elapsed = 0,
    active = false;
  const run = crypto.randomUUID();
  return (duration = 0, running = true) => {
    t.mock.timers.tick(duration * minute);
    if (active) elapsed += duration * minute;
    active = running;
    return game(seq === 0 ? "begin" : "timer", {
      run,
      elapsed,
      running,
      minutes,
      sequence: seq++,
      at: Date.now(),
    });
  };
}

test("Pomodoro ignores pauses, both breaks and duplicates, counts complete cycles and all concurrent milestones", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-10T07:00:00+05:45"),
  });
  const db = fixture(t);
  const { game } = await player(db);
  const tick = stopwatch(game, t);
  await tick();
  assert.equal(progress(await tick(20, false), "day-30"), 20);
  assert.equal(progress(await tick(37), "day-30"), 20);
  assert.equal(progress(await tick(10), "day-30"), 25);
  assert.equal((await tick(5)).balance, 20);
  assert.equal((await tick(40)).balance, 60);
  assert.equal(progress(await tick(39), "day-cycle"), 0);
  const first = await tick(1);
  assert.equal(progress(first, "day-cycle"), 1);
  assert.equal(first.balance, 110);
  assert.equal(progress(await tick(15), "week-180"), 100);
  assert.equal((await tick(130)).balance, 210);
  assert.equal((await tick(130)).balance, 210);
  const fourth = await tick(115, false);
  assert.equal(progress(fourth, "week-cycles"), 4);
  assert.equal(fourth.balance, 560);
  assert.deepEqual(await game(), fourth);
  db.reopen();
  assert.deepEqual(await game(), fourth);
});

test("Server clock caps invented elapsed time and a reset cannot combine incomplete cycles", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-12T10:00:00Z"),
  });
  const { game } = await player(fixture(t));
  const report = {
    run: "clock",
    minutes: settings,
    sequence: 0,
    at: Date.now(),
    elapsed: 0,
    running: true,
  };
  await game("begin", report);
  t.mock.timers.tick(2 * minute);
  const forged = {
    ...report,
    sequence: 1,
    elapsed: 900 * minute,
    at: Date.now() + 900 * minute,
  };
  const state = await game("timer", forged);
  assert.equal(progress(state, "week-180"), 2);
  assert.equal(state.balance, 0);
  assert.deepEqual(await game("timer", forged), state);
  const custom = { work: 1, short: 1, long: 3 };
  let timer = stopwatch(game, t, custom);
  await timer();
  await timer(5, false);
  timer = stopwatch(game, t, custom);
  await timer();
  assert.equal(progress(await timer(1), "week-cycles"), 0);
  assert.equal(progress(await timer(6), "week-cycles"), 1);
});

test("One work period straddling a local Monday belongs to both days in the right proportions", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-13T23:30:00+05:45"),
  });
  const { game } = await player(fixture(t));
  const timer = stopwatch(game, t, { ...settings, work: 60 });
  await timer();
  const state = await timer(33);
  assert.equal(state.balance, 20);
  assert.equal(progress(state, "week-180"), 3);
  assert.equal(progress(state, "day-30"), 3);
  assert.equal((await timer(27)).balance, 40);
});

test("SQLite and PostgreSQL have the same default catalogue and support additional templates from data", async (t) => {
  const migration = readFileSync(
    new URL("../supabase/migrations/20261212000100_game.sql", import.meta.url),
    "utf8",
  );
  assert(migration.includes(seedGame.trim()));
  const db = fixture(t);
  const { game } = await player(db);
  const admin = new DatabaseSync(db.file);
  try {
    admin.exec(`insert into game_quests values('bonus','day','tasks','Бонус',2,5,9);
      insert into game_items values('test','hat','Новая шапка',15,'/cosmetics/new.svg',40);`);
    await game("create", { task: "abc" });
    const state = await game("create", { task: "def" });
    assert.equal(progress(state, "bonus"), 2);
    assert.equal(state.balance, 15);
    assert.deepEqual((await game("buy", { item: "test" })).equipped, {
      hat: "test",
    });
    assert.throws(
      () => admin.exec("update game_wallets set balance=-1"),
      /CHECK/,
    );
  } finally {
    admin.close();
  }
});
