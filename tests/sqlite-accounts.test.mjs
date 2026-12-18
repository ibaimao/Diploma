import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { initGame, localGame } from "../server/sqlite-game.ts";
import { seedGame, wardrobeSeed } from "../server/gameSeed.ts";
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
    "profile_version",
    "tutorial",
  ]);
  assert.equal(profile.tutorial, "welcome");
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
    assert.equal(profile.tutorial, "idle");
    const wallet = await call(
      "game",
      { id: profile.id, zone: "UTC", type: "state" },
      { cookie },
    );
    assert.equal((await wallet.json()).balance, 0);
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

test("Tutorial progress belongs to the account and replay never grants another welcome credit", async (t) => {
  const db = fixture(t);
  const a = await player(db);
  const b = await player(db, "Лиса");
  const progress = async (auth) =>
    (await (await db.call("session", {}, auth)).json()).profile.tutorial;
  const set = (step, id = a.id) => db.call("tutorial", { id, step }, a.auth);
  assert.equal(
    (await db.call("tutorial", { id: a.id, step: "done" })).status,
    401,
  );
  assert.equal((await set("done", b.id)).status, 409);
  assert.equal((await set("!")).status, 400);
  assert.equal((await set("week-next")).status, 200);
  db.reopen();
  assert.equal(await progress(a.auth), "week-next");
  assert.equal(await progress(b.auth), "welcome");
  for (const step of ["done", "first-add", "skipped", "first-add", "done"]) {
    assert.equal((await set(step)).status, 200);
    assert.equal((await a.game()).balance, 20);
  }
  await db.call("logout", {}, a.auth);
  const response = await db.call("login", { login: "Ученик", password });
  const auth = { cookie: response.headers.get("set-cookie").split(";")[0] };
  assert.equal(await progress(auth), "done");
  const wallet = await db.call(
    "game",
    { id: a.id, zone: "UTC", type: "state" },
    auth,
  );
  assert.equal((await wallet.json()).balance, 20);
  const check = new DatabaseSync(db.file, { readOnly: true });
  try {
    assert.equal(
      check
        .prepare(
          "select count(*) n from game_operations where account_id=? and operation_key='welcome' and amount=20",
        )
        .get(a.id).n,
      1,
    );
  } finally {
    check.close();
  }
});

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
  assert.equal(initial.balance, 20);
  assert.equal(initial.quests.length, 9);
  assert.deepEqual(
    initial.quests.map((q) => q.reward),
    [10, 20, 40, 50, 70, 100, 150, 200, 5],
  );
  assert.equal(new Set(initial.items.map((i) => i.category)).size, 5);
  for (const category of ["hat", "coat", "neck", "clothes", "room"])
    assert(initial.items.filter((i) => i.category === category).length >= 3);
  const forged = await a.request("buy", {
    item: "tabby",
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
  assert.equal(first.balance, 30);
  assert.equal(progress(first, "week-tasks"), 1);
  assert.equal(first.quests[0].completed, true);
  await Promise.all([
    a.game("buy", { item: "santa", price: 0 }),
    a.game("buy", { item: "santa" }),
  ]);
  db.reopen();
  const after = await a.game();
  assert.equal(after.balance, 25);
  assert.equal(progress(after, "week-accessory"), 1);
  assert.deepEqual(after.inventory, ["santa"]);
  assert.deepEqual(after.equipped, { hat: "santa" });
  assert.deepEqual(await b.game(), initial);
  for (let i = 0; i < 6; i++) await a.game("create", { task: "t" + i });
  assert.equal((await a.game()).balance, 95);
  assert.equal((await a.request("buy", { item: "sky" })).status, 404);
  assert.equal((await a.game("buy", { item: "pompom" })).balance, 65);
  const reused = await a.game("equip", { item: "santa" });
  assert.equal(reused.balance, 65);
  assert.deepEqual(reused.equipped, { hat: "santa" });
  assert.deepEqual((await a.game("remove", { category: "hat" })).equipped, {});
  assert.deepEqual((await a.game("buy", { item: "santa" })).equipped, {});
  assert.equal(
    (await a.request("equip", { item: "santa", prior: "pompom" })).status,
    409,
  );
  const check = new DatabaseSync(db.file, { readOnly: true });
  try {
    const ops = check
      .prepare(
        "select amount from game_operations where account_id=? order by rowid",
      )
      .all(a.id);
    assert.deepEqual(
      ops.map((op) => op.amount),
      [20, 10, -10, 5, 70, -30],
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
  assert.equal(state.balance, 30);
  assert.equal(progress(state, "day-task"), 0);
  assert.equal(progress(state, "week-tasks"), 1);
  for (let i = 0; i < 7; i++)
    state = await game("create", { task: "sun-" + i });
  assert.equal(state.balance, 110);
  assert.equal(progress(state, "week-tasks"), 7);
  t.mock.timers.tick(86400000);
  db.reopen();
  state = await game();
  assert.equal(state.balance, 110);
  assert(state.quests.every((q) => !q.completed && q.progress === 0));
  for (let i = 0; i < 7; i++)
    state = await game("create", { task: "mon-" + i });
  assert.equal(state.balance, 190);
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
  assert.equal((await tick(5)).balance, 40);
  assert.equal((await tick(40)).balance, 80);
  assert.equal(progress(await tick(39), "day-cycle"), 0);
  const first = await tick(1);
  assert.equal(progress(first, "day-cycle"), 1);
  assert.equal(first.balance, 130);
  assert.equal(progress(await tick(15), "week-180"), 100);
  assert.equal((await tick(130)).balance, 230);
  assert.equal((await tick(130)).balance, 230);
  const fourth = await tick(115, false);
  assert.equal(progress(fourth, "week-cycles"), 4);
  assert.equal(fourth.balance, 580);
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
  assert.equal(state.balance, 20);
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
  assert.equal(state.balance, 40);
  assert.equal(progress(state, "week-180"), 3);
  assert.equal(progress(state, "day-30"), 3);
  assert.equal((await timer(27)).balance, 60);
});

test("SQLite and PostgreSQL have the same default catalogue and support additional templates from data", async (t) => {
  const migration = readFileSync(
    new URL("../supabase/migrations/20261212000100_game.sql", import.meta.url),
    "utf8",
  );
  assert(migration.includes(seedGame.trim()));
  const wardrobe = readFileSync(
    new URL(
      "../supabase/migrations/20261215000100_wardrobe.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert(wardrobe.includes(wardrobeSeed.trim()));
  const db = fixture(t);
  const { game } = await player(db);
  const admin = new DatabaseSync(db.file);
  try {
    admin.exec(`insert into game_quests values('bonus','day','tasks','Бонус',2,5,9);
      insert into game_items(id,category,name,price,art,position) values('test','hat','Новая шапка',15,'/cosmetics/new.svg',40);`);
    await game("create", { task: "abc" });
    const state = await game("create", { task: "def" });
    assert.equal(progress(state, "bonus"), 2);
    assert.equal(state.balance, 35);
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

test("Existing wallets retain hidden items, custom templates, progress and the original purchase ledger", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`create table accounts(id text primary key);
 insert into accounts values ('owner'),('other');
 create table game_items(id text primary key,category text,name text,price integer,art text,position integer);
 create table game_quests(id text primary key,period text,metric text check(metric in ('tasks','minutes','cycles')),title text,target integer,reward integer,position integer);
 ${seedGame}
 insert into game_quests values ('custom','day','tasks','Ещё одно',2,3,20);
 create table game_wallets(account_id text primary key,balance integer,progress text,inventory text,equipped text,clock text);
 insert into game_wallets values ('owner',220,'{"week:2026-12-14":{"tasks":4,"workMs":60000,"cycles":1,"earned":[]}}',
 '["sky","lilac","jade"]','{"hat":"sky","neck":"jade"}','null');
 create table game_operations(account_id text, operation_key text, amount integer,created_at text default current_timestamp,primary key(account_id,operation_key));
 insert into game_operations values ('owner','purchase:sky',-30,'2026-12-03');`);
  initGame(db);
  initGame(db);
  const act = (id, type = "state", item) =>
    localGame(
      db,
      id,
      { id, type, item, zone: "UTC" },
      Date.parse("2026-12-15T12:00Z"),
    );
  const owner = act("owner"),
    other = act("other");
  assert.deepEqual(owner.equipped, { hat: "sky", neck: "jade" });
  assert.deepEqual(owner.inventory, ["sky", "lilac", "jade"]);
  assert.equal(owner.balance, 220);
  for (const id of owner.inventory) {
    assert(owner.items.some((it) => it.id === id));
    assert(!other.items.some((it) => it.id === id));
    assert.throws(() => act("other", "buy", id), /не найден/);
  }
  assert.equal(progress(owner, "week-tasks"), 4);
  assert.equal(progress(owner, "week-accessory"), 0);
  assert.equal(progress(owner, "custom"), 0);
  assert.deepEqual(act("owner", "equip", "lilac").equipped, {
    hat: "lilac",
    neck: "jade",
  });
  assert.equal(db.prepare("select count(*) n from game_operations").get().n, 1);
  assert.equal(progress(act("owner", "buy", "scarf"), "week-accessory"), 1);
  assert.equal(act("owner").balance, 185);
});

test("The cowboy hat is withdrawn from sale but existing owners can still wear it", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`create table accounts(id text primary key);
    insert into accounts values ('owner'),('other');`);
  initGame(db);
  const now = Date.parse("2026-12-15T12:00Z");
  const act = (id, type = "state") =>
    localGame(
      db,
      id,
      { id, type, item: "western", category: "hat", zone: "UTC" },
      now,
    );
  assert(!act("other").items.some((item) => item.id === "western"));
  // Simulate a purchase with the preceding catalogue, then reopen the database.
  db.exec(`update game_items set retired=0 where id='western';
    insert into game_wallets values ('owner',100,'{}','[]','{}','null');`);
  const purchased = act("owner", "buy");
  initGame(db);
  const owner = act("owner");
  assert.deepEqual(owner.inventory, ["western"]);
  assert.deepEqual(owner.equipped, { hat: "western" });
  assert.deepEqual(owner.quests, purchased.quests);
  assert(!act("other").items.some((item) => item.id === "western"));
  assert.throws(() => act("other", "buy"), /не найден/);
  assert.deepEqual(act("owner", "remove").equipped, {});
  const restored = act("owner", "equip");
  assert.deepEqual(restored.equipped, { hat: "western" });
  assert.equal(restored.balance, purchased.balance);
  assert.equal(
    db
      .prepare(
        "select count(*) n from game_operations where operation_key='purchase:western'",
      )
      .get().n,
    1,
  );
});

test("Weekly purchase only rewards paid new hats, neckwear, clothing or bowls, once per local week", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(
    "create table accounts(id text primary key);insert into accounts values ('p')",
  );
  initGame(db);
  db.exec("insert into game_wallets values ('p',1000,'{}','[]','{}','null')");
  let now = Date.parse("2026-12-13T23:59:59+05:45");
  const act = (type, item) =>
    localGame(
      db,
      "p",
      { type, item, id: "p", zone: "Asia/Kathmandu", category: "hat" },
      now,
    );
  for (const id of ["ginger", "fish", "garland", "yarn"])
    assert.equal(progress(act("buy", id), "week-accessory"), 0);
  assert.equal(progress(act("remove"), "week-accessory"), 0);
  const start = act("state").balance;
  const first = act("buy", "santa");
  assert.equal(first.balance, start - 10 + 5);
  assert.equal(progress(first, "week-accessory"), 1);
  assert.equal(act("buy", "santa").balance, first.balance);
  assert.equal(act("buy", "pompom").balance, first.balance - 30);
  now += 1000;
  assert.equal(progress(act("equip", "santa"), "week-accessory"), 0);
  assert.equal(progress(act("buy", "santa"), "week-accessory"), 0);
  for (const [item, price] of [
    ["bow", 40],
    ["mint", 30],
    ["moon", 40],
  ]) {
    const before = act("state");
    assert.equal(progress(before, "week-accessory"), 0);
    const purchase = act("buy", item);
    assert.equal(purchase.balance, before.balance - price + 5);
    assert.equal(progress(purchase, "week-accessory"), 1);
    now += 7 * 86400000;
  }
  assert.deepEqual(act("state").equipped, {
    coat: "ginger",
    hat: "santa",
    neck: "bow",
    clothes: "mint",
    room: "moon",
  });
  assert.equal(
    db
      .prepare(
        "select count(*) n from game_operations where operation_key like '%:week-accessory'",
      )
      .get().n,
    4,
  );
});

test("A single work interval feeds every daily and weekly goal; no partial Pomodoro or replay", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-15T10:00Z"),
  });
  const db = fixture(t),
    { game } = await player(db);
  const admin = new DatabaseSync(db.file);
  admin.exec(`insert into game_quests values ('rounds','day','pomodoros','Раунды',8,20,10),
 ('weekly-rounds','week','pomodoros','Раунды',12,40,11)`);
  admin.close();
  const begin = {
    run: "first",
    minutes: settings,
    sequence: 0,
    at: Date.now(),
    elapsed: 0,
    running: true,
  };
  await game("begin", begin);
  t.mock.timers.tick(12 * minute + 30000);
  const early = {
    ...begin,
    sequence: 1,
    at: Date.now(),
    elapsed: 12 * minute + 30000,
    running: false,
  };
  const first = await game("timer", early);
  assert.equal(progress(first, "rounds"), 0);
  for (const key of ["day-30", "day-60", "week-180", "week-360"])
    assert.equal(progress(first, key), 12);
  const tick = stopwatch(game, t);
  await tick();
  const after = await tick(25);
  assert.equal(progress(after, "day-30"), 30);
  for (const key of ["day-60", "week-180", "week-360"])
    assert.equal(progress(after, key), 37);
  for (const key of ["rounds", "weekly-rounds"])
    assert.equal(progress(after, key), 1);
  await game("begin", begin);
  await game("timer", early);
  assert.deepEqual(await tick(5), after);
  const full = await tick(85, false);
  for (const key of ["rounds", "weekly-rounds"])
    assert.equal(progress(full, key), 4);
  for (const key of ["day-cycle", "week-cycles"])
    assert.equal(progress(full, key), 1);
  assert.equal(progress(full, "week-360"), 112);
  assert.equal(full.balance, 130);
});

test("Queued pause and resume retain their original order if the whole queue arrives at once", async (t) => {
  const at = Date.parse("2026-12-15T10:00Z");
  t.mock.timers.enable({ apis: ["Date"], now: at });
  const { game } = await player(fixture(t));
  const run = "delayed",
    minutes = settings;
  await game("begin", {
    at,
    run,
    minutes,
    running: true,
    sequence: 0,
    elapsed: 0,
  });
  t.mock.timers.tick(50 * minute);
  for (const [sequence, wall, running, work] of [
    [1, 10, false, 10],
    [2, 35, true, 10],
    [3, 50, false, 25],
  ]) {
    await game("timer", {
      run,
      minutes,
      sequence,
      running,
      at: at + wall * minute,
      elapsed: work * minute,
    });
  }
  const state = await game();
  for (const key of ["day-30", "day-60", "week-180", "week-360"])
    assert.equal(progress(state, key), 25);
  assert.equal(state.balance, 20);
});

const draft = {
  id: "draft",
  title: "Доклад",
  note: "я".repeat(1000),
  planned_date: null,
  estimated_minutes: null,
  priority: "high",
  completed: false,
  category: "",
  actual_minutes: 0,
  schedule_blocks: [],
  deadline: null,
};
const series = {
  id: "lecture",
  title: "Физика",
  weekly: true,
  date: "2027-01-05",
  start: "11:00",
  end: "12:00",
};
function planApi(db, owner) {
  const post = (body) =>
    db.call("plan", { id: owner.id, zone: "UTC", ...body }, owner.auth);
  const read = async () => (await post({})).json();
  const put = (revision, patch, write = crypto.randomUUID()) =>
    post({ revision, patch, write });
  async function save(patch) {
    const res = await put((await read()).revision, patch);
    assert.equal(res.status, 200);
    return res.json();
  }
  return { post, put, read, save };
}
test("Plan migration preserves the old tray, checks ownership and uses one revision for tasks, placements and events", async (t) => {
  const db = fixture(t),
    a = await player(db),
    b = await player(db, "Лиса");
  const sql = new DatabaseSync(db.file);
  sql
    .prepare("INSERT INTO unplaced_tasks VALUES (?,7,?)")
    .run(a.id, JSON.stringify([draft]));
  sql.close();
  db.reopen();
  const { read, put, post } = planApi(db, a);
  assert.equal((await db.call("plan", { id: a.id })).status, 401);
  assert.equal((await post({ id: b.id })).status, 403);
  assert.equal((await post({ id: b.id, history: true })).status, 403);
  const old = await read();
  assert.equal(old.revision, 7);
  assert.deepEqual(old.plan.tasks, [draft]);
  assert.equal((await put(7, { tasks: [draft, draft] })).status, 400);
  assert.equal(
    (await put(7, { events: [{ ...series, excludedDates: ["bad"] }] })).status,
    400,
  );
  assert.equal(
    (await put(7, { minutes: { work: 61, short: 3, long: 20 } })).status,
    400,
  );
  const placed = { ...draft, planned_date: "2027-01-05", day_tail_order: 1 };
  const patch = { tasks: [placed], events: [series] };
  assert.equal((await put(7, patch, "request")).status, 200);
  assert.equal((await put(7, patch, "request")).status, 200);
  assert.equal((await put(7, { tasks: [] })).status, 409);
  db.reopen();
  const next = await read();
  assert.equal(next.revision, 8);
  assert.deepEqual(next.plan.tasks, [placed]);
  assert.deepEqual(next.plan.events, [series]);
  assert.deepEqual((await planApi(db, b).read()).plan.tasks, []);
  assert.equal((await a.game()).balance, 20);
});
test("Explicit imports from two computers preserve new values, deletions and wallet", async (t) => {
  const db = fixture(t),
    a = await player(db);
  const { save, read } = planApi(db, a);
  const minutes = { work: 40, short: 5, long: 15 };
  const legacy = { importing: true, tasks: [draft], events: [series], minutes };
  await save(legacy);
  await save(legacy);
  const newer = { ...draft, title: "Новая версия" };
  const skipped = { ...series, excludedDates: [series.date] };
  await save({ tasks: [newer], events: [skipped] });
  const other = { ...draft, id: "other", planned_date: "2027-01-04" };
  await save({
    ...legacy,
    tasks: [draft, other],
    minutes: { ...minutes, work: 5 },
  });
  assert.deepEqual((await read()).plan.tasks, [newer, other]);
  assert.deepEqual((await read()).plan.events, [skipped]);
  assert.deepEqual((await read()).plan.minutes, minutes);
  await save({ tasks: [other], events: [] });
  await save(legacy);
  db.reopen();
  assert.deepEqual((await read()).plan.tasks, [other]);
  assert.deepEqual((await read()).plan.events, []);
  assert.equal((await a.game()).balance, 20);
});
test("Two devices share one clock, work, breaks, history and rewards across Monday midnight", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-13T23:59:30Z"),
  });
  const db = fixture(t),
    a = await player(db);
  const { save, read, put, post } = planApi(db, a);
  const game = async () =>
    (
      await db.call("game", { id: a.id, zone: "UTC", type: "state" }, a.auth)
    ).json();
  const history = async () =>
    (await (await post({ history: true })).json()).history;
  const tick = () => save({ command: { kind: "tick" } });
  await save({ tasks: [draft], minutes: { work: 1, short: 1, long: 3 } });
  const start = await save({ command: { kind: "start", taskId: draft.id } });
  t.mock.timers.tick(60_000);
  const results = await Promise.all([
    put(start.revision, { command: { kind: "tick" } }),
    put(start.revision, { command: { kind: "tick" } }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await history()).length, 1);
  assert.equal((await read()).plan.timer.session.phase, "short");
  assert.equal((await read()).plan.tasks[0].actual_minutes, 1);
  await save({ command: { kind: "pause" } });
  t.mock.timers.tick(15 * 60_000);
  db.reopen();
  assert.equal((await read()).plan.timer.session.endsAt, null);
  await save({ command: { kind: "resume" } });
  for (let i = 0; i < 6; i++) {
    t.mock.timers.tick(60_000);
    await tick();
  }
  const after = await read();
  assert.equal(after.plan.timer.session.phase, "long");
  const log = await history();
  assert.equal(log.filter((s) => s.phase === "work" && s.finished).length, 4);
  assert.equal(log.filter((s) => s.phase === "short").length, 3);
  assert.equal(after.plan.tasks[0].actual_minutes, 7);
  const wallet = await game();
  for (const id of ["day-30", "day-60", "week-180", "week-360"])
    assert.equal(progress(wallet, id), 3);
  for (const id of ["day-cycle", "week-cycles"])
    assert.equal(progress(wallet, id), 1);
  assert.equal(wallet.balance, 80);
  t.mock.timers.tick(12_000);
  const completed = await save({ tasks: [{ ...draft, completed: true }] });
  assert.equal(completed.plan.timer, null);
  assert.equal(completed.plan.tasks[0].actual_minutes, 7.2);
  assert.equal((await game()).balance, 80);
  const sql = new DatabaseSync(db.file);
  const periods = JSON.parse(
    sql
      .prepare("SELECT progress FROM game_wallets WHERE account_id=?")
      .get(a.id).progress,
  );
  sql.close();
  for (const key of ["day:2026-12-13", "week:2026-12-07"])
    assert.equal(periods[key].workMs, 30000);
  for (const key of ["day:2026-12-14", "week:2026-12-14"])
    assert.equal(periods[key].workMs, 210000);
});
