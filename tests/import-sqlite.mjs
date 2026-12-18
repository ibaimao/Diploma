import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { openLocalAccounts } from "../server/sqlite-accounts.ts";
const origin = process.env.APP_URL ?? "http://localhost:8788";
for (const url of [origin, process.env.SUPABASE_URL])
  assert(
    ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
    "Disposable local stacks only",
  );
const file = join(mkdtempSync(join(tmpdir(), "planner-import-")), "old.sqlite");
const db = openLocalAccounts(file);
const login = "move-" + crypto.randomUUID().slice(0, 8),
  password = crypto.randomUUID();
function client(local) {
  let cookie = "";
  return async (action, values) => {
    const req = new Request(origin + "/api/account/" + action, {
      method: values ? "POST" : "GET",
      headers: { origin, cookie, "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const response = local ? await db.respond(req, action) : await fetch(req);
    if (response.headers.get("set-cookie"))
      cookie = response.headers
        .getSetCookie()
        .map((s) => s.split(";")[0])
        .join("; ");
    const result = await response.json();
    assert.equal(response.status, 200, action + " " + result.error);
    return result;
  };
}
const src = client(true),
  dst = client(false);
for (const client of [src, dst])
  await client("register", { login, password, repeat: password });
const id = (await src("session")).profile.id;
const target = (await dst("session")).profile.id;
await src("profile", {
  id,
  name: "Лиза",
  avatar: "fox",
  planning_areas: ["study"],
});
const game = (type = "state") =>
  dst("game", { id: target, type, item: "santa", zone: "UTC" });
const task = {
  id: "stable",
  title: "Семинар",
  category: "",
  planned_date: null,
  estimated_minutes: 20,
  completed: false,
  priority: "none",
  deadline: null,
  schedule_blocks: [],
  actual_minutes: 0,
};
const event = {
  id: "test",
  date: "2027-01-02",
  start: "",
  end: "",
  weekly: true,
  title: "Практика",
  excludedDates: ["2027-01-09"],
};
let revision = 0;
for (const patch of [
  {
    tasks: [task],
    events: [event],
    minutes: { work: 30, short: 3, long: 20 },
    lesson: { step: "done", examples: null },
  },
  { command: { kind: "start", taskId: task.id } },
  { command: { kind: "pause" } },
]) {
  const updated = await src("plan", {
    id,
    revision,
    write: crypto.randomUUID(),
    zone: "UTC",
    patch,
  });
  revision = updated.revision;
}
const old = await src("game", { id, type: "buy", item: "santa", zone: "UTC" });
db.close();
const run = (confirm = [], secret = password) =>
  execFileSync(
    process.execPath,
    ["scripts/import-sqlite.mjs", file, login, ...confirm],
    {
      env: { ...process.env, LOCAL_PASSWORD: secret, BETA_PASSWORD: password },
      encoding: "utf8",
      stdio: "pipe",
    },
  );
assert.throws(() => run([target], "wrong-password"));
assert.throws(() => run([crypto.randomUUID()]));
assert(run().includes(target));
assert.equal((await game()).balance, 20);
console.log(run([target]));
assert.deepEqual(await game(), old);
const plan = () => dst("plan", { id: target });
const first = await plan();
assert.equal(first.plan.tasks.length, 1);
assert.deepEqual(first.plan.events, [event]);
assert.equal(first.plan.timer, null);
assert.equal(first.plan.minutes.work, 30);
assert.equal(first.plan.lesson.step, "done");
assert.equal((await dst("session")).profile.display_name, "Лиза");
const newer = { ...first.plan.tasks[0], title: "Обновлено в бете" };
await dst("plan", {
  id: target,
  zone: "UTC",
  revision: first.revision,
  write: crypto.randomUUID(),
  patch: { tasks: [newer], events: [] },
});
await dst("game", { type: "remove", category: "hat", id: target, zone: "UTC" });
console.log(run([target]));
assert.deepEqual((await plan()).plan.tasks, [newer]);
assert.deepEqual((await plan()).plan.events, []);
assert.deepEqual(await game(), { ...old, equipped: {} });
assert.equal(
  (await dst("plan", { id: target, history: true })).history.length,
  1,
);
console.log(
  "Confirmed SQLite migration, history, wallet, newer data and retry: PASS",
);
