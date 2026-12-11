import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "vite";

let server, plan, scheduling, pages, calendarMinutes;
before(async () => {
  server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  plan = await server.ssrLoadModule("/src/features/calendar/smartPlanning.ts");
  scheduling = await server.ssrLoadModule(
    "/src/features/calendar/scheduling.ts",
  );
  ({ slotPages: pages } = await server.ssrLoadModule(
    "/src/features/calendar/PlacementOptions.tsx",
  ));
  ({ calendarMinutes } = await server.ssrLoadModule(
    "/src/features/timer/pomodoro.ts",
  ));
});
after(() => server?.close());
const day = "2027-06-07",
  now = new Date(day + "T07:00");
const at = (clock) => +new Date(day + "T" + clock);
const task = {
  id: "draft",
  title: "Доклад",
  estimated_minutes: 25,
  planned_date: null,
  actual_minutes: 0,
  completed: false,
  category: "",
  priority: "medium",
  deadline: null,
  schedule_blocks: [],
};
const due = (clock) => ({
  kind: "datetime",
  at: new Date(at(clock)).toISOString(),
});
const event = (start, end, extra = {}) => ({
  id: "e",
  title: "Лекция",
  date: day,
  start,
  end,
  weekly: false,
  ...extra,
});
const candidates = (draft, events = [], date = day) => [
  ...plan.suggestSlot(draft, date, [], events, now),
];

test("Pages exhaust exactly 0, 1, 2, 3, 4, 5 or 9 valid minute starts without repetition", () => {
  for (const n of [0, 1, 2, 3, 4, 5, 9]) {
    const draft = { ...task, deadline: due("08:" + (24 + n)) };
    const next = pages(plan.suggestSlot(draft, day, [], [], now));
    const seen = [];
    let page;
    do {
      page = next();
      assert.equal(page.cards.length, Math.min(3, n - seen.length));
      seen.push(...page.cards.map((slot) => slot.start));
    } while (!page.last);
    assert.deepEqual(
      seen,
      Array.from({ length: n }, (_, i) => at("08:00") + i * 60000),
    );
  }
});
test("A proposal uses the actual timer settings, including long breaks but no trailing break", () => {
  assert.equal(calendarMinutes(75), 85);
  assert.equal(calendarMinutes(101), 131);
  const settings = { work: 15, short: 3, long: 9 };
  const draft = { ...task, estimated_minutes: 75 };
  const slot = plan.suggestSlot(draft, day, [], [], now, settings).next().value;
  assert.equal((slot.end - slot.start) / 60000, 93);
  assert.equal(plan.isSlotAvailable(slot, draft, [], [], now, settings), true);
  assert.equal(plan.isSlotAvailable(slot, draft, [], [], now), false);
  assert.equal(
    plan.isSlotAvailable(
      slot,
      draft,
      [],
      [event("08:30", "08:31")],
      now,
      settings,
    ),
    false,
  );
  assert.equal(
    plan.isSlotAvailable(
      slot,
      draft,
      [],
      [],
      new Date(slot.start + 1),
      settings,
    ),
    false,
  );
});
test("Weekly and yearly commitments, earlier load and unslotted estimates count", () => {
  for (const repeat of [
    { date: "2027-05-31", weekly: true },
    { date: "2026-06-07", yearly: true },
  ]) {
    const slots = candidates(task, [event("09:00", "10:00", repeat)]);
    assert(slots.length > 0);
    for (const s of slots)
      assert(s.end <= at("09:00") || s.start >= at("10:00"));
  }
  for (const partial of [event("11:00", ""), event("", "11:00")]) {
    const proposed = candidates(task, [partial]);
    assert(proposed.length > 0);
    assert(
      proposed.every((s) => s.end <= at("11:00") || s.start >= at("11:00")),
    );
  }
  assert.equal(candidates(task, [event("00:00", "08:00")]).length, 0);
  const unplaced = {
    ...task,
    id: "essay",
    planned_date: day,
    estimated_minutes: 450,
  };
  assert.equal(
    plan.suggestSlot(task, day, [unplaced], [], now).next().done,
    true,
  );
  // The task's own previous block is available when rescheduling.
  const [placed] = scheduling.placeTask([task], task.id, day, "08:00", []);
  assert.equal(
    plan.suggestSlot(task, day, [placed], [], now).next().value.start,
    at("08:00"),
  );
});
test("Meals must fit continuously in their windows, and rest must fit separately", () => {
  for (const [from, to] of [
    ["08:20", "09:40"],
    ["12:40", "14:20"],
    ["18:20", "20:40"],
  ])
    assert.equal(candidates(task, [event(from, to)]).length, 0);
  const limits = {
    ...plan.planningLimits,
    closes: 600,
    meals: [{ from: 480, to: 600, minutes: 30 }],
  };
  const get = (estimate) =>
    plan.suggestSlot(
      { ...task, estimated_minutes: estimate },
      day,
      [],
      [],
      now,
      { work: 60, short: 5, long: 15 },
      limits,
    );
  assert.equal(get(31).next().done, true);
  assert.equal(get(30).next().done, false);
  const booking = plan
    .suggestSlot(task, day, [], [], new Date(day + "T15:30:05"))
    .next().value;
  assert.equal(booking.start, at("15:31"));
  assert.equal(
    plan.suggestSlot(task, day, [], [], new Date(day + "T21:15")).next().done,
    true,
  );
});
test("Ranking prefers lighter days, diversifies the first page, respects the deadline or 14 days", () => {
  const events = [event("10:00", "12:00")];
  const all = candidates(task, events, null);
  assert.equal(all[0].day, "2027-06-08");
  assert.equal(new Set(all.slice(0, 3).map((s) => s.day)).size, 3);
  assert.equal(new Set(all.map((s) => s.day)).size, 14);
  assert.equal(new Set(all.map((s) => s.start)).size, all.length);
  const extended = candidates(
    { ...task, deadline: { kind: "date", date: "2027-06-23" } },
    events,
    null,
  );
  assert(extended.some((s) => s.day === "2027-06-23"));
  assert(extended.every((s) => s.day <= "2027-06-23"));
  assert.equal(candidates(task, [], "2027-06-06").length, 0);
});
test("Manual start-only, date-only and overnight placement bypass lifestyle rules and still check conflicts", () => {
  const none = { ...task, estimated_minutes: null };
  const [point] = scheduling.placeTask([none], task.id, day, "23:07", []);
  assert.equal(point.planned_start, "23:07");
  assert.deepEqual(point.schedule_blocks, []);
  const [untimed] = scheduling.placeTask([task], task.id, day, null, []);
  assert.equal(untimed.planned_date, day);
  assert.deepEqual(untimed.schedule_blocks, []);
  const other = { ...task, id: "other" };
  assert.throws(
    () => scheduling.placeTask([other, point], other.id, day, "23:00", []),
    /занято/,
  );
  assert.throws(
    () =>
      scheduling.placeTask(
        [{ ...none, deadline: due("20:00") }],
        task.id,
        day,
        "20:01",
        [],
      ),
    /срока/,
  );
  const [overnight] = scheduling.placeTask(
    [{ ...task, estimated_minutes: 75 }],
    task.id,
    day,
    "23:00",
    [],
  );
  assert.equal(
    Date.parse(overnight.schedule_blocks[0].ends_at),
    at("23:00") + 85 * 60000,
  );
});
test("Batch scoring uses urgency, importance and risk and reserves each block before the next", () => {
  const priority = (id, priority, deadline, minutes = 25) => ({
    ...task,
    id,
    priority,
    deadline,
    estimated_minutes: minutes,
    planned_date: day,
  });
  const queue = [
    priority("later", "high", null),
    priority("first", "high", due("09:00")),
    priority("last", "low", null),
    priority("risk", "high", due("09:00"), 30),
  ];
  const suggestions = plan.suggestForTasks(queue, [], [], now);
  assert.deepEqual([...suggestions.keys()], ["risk", "first", "later", "last"]);
  const sorted = [...suggestions.values()].sort((a, b) => a.start - b.start);
  assert(sorted.every((slot, i) => !i || sorted[i - 1].end <= slot.start));
  assert(queue.every((t) => !t.schedule_blocks.length));
});
