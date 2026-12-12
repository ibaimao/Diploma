import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createServer } from "vite";

let server, plan, scheduling, calendarMinutes;
before(async () => {
  server = await createServer({
    cacheDir: "node_modules/.vite-test-smart-planning",
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  plan = await server.ssrLoadModule("/src/features/calendar/smartPlanning.ts");
  scheduling = await server.ssrLoadModule(
    "/src/features/calendar/scheduling.ts",
  );
  ({ calendarMinutes } = await server.ssrLoadModule(
    "/src/features/timer/pomodoro.ts",
  ));
});
after(() => server?.close());
beforeEach((t) => {
  t.mock.timers.enable({ apis: ["Date"], now: +new Date("2027-06-06T07:00") });
});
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

test("Near-identical starts collapse to the earliest feasible option even at a tight deadline", () => {
  for (const [deadline, clocks] of [
    ["08:24", []],
    ["08:25", ["08:00"]],
    ["08:26", ["08:00"]],
    ["08:54", ["08:00"]],
    ["08:55", ["08:00", "08:30"]],
    ["09:25", ["08:00", "09:00"]],
  ]) {
    const slots = candidates({ ...task, deadline: due(deadline) });
    assert.deepEqual(
      slots.map((slot) => plan.slotClock(slot.start)),
      clocks,
    );
  }
  const [justFits] = candidates({ ...task, deadline: due("10:42") }, [
    event("08:30", "10:17"),
  ]).filter((slot) => slot.start >= at("10:17"));
  assert.equal(justFits.start, at("10:17"));
});

test("Every new page spreads times over the day without repeating or clustering starts", () => {
  const history = [];
  const bookings = [];
  let page;
  do {
    page = plan.slotPage(plan.suggestSlot(task, day, [], [], now), history);
    if (!page.last) assert.equal(page.cards.length, 3);
    assert(page.cards.length > 0);
    if (history.length < 3) {
      const hours = page.cards.map((slot) => new Date(slot.start).getHours());
      assert(hours.some((hour) => hour < 12));
      assert(hours.some((hour) => hour >= 12 && hour < 17));
      assert(hours.some((hour) => hour >= 17));
    }
    history.push(page.cards);
    bookings.push(...page.cards.map((slot) => slot.start));
    assert(history.length < 15);
  } while (!page.last);
  bookings.sort((a, b) => a - b);
  assert(bookings.length > 9);
  assert(
    bookings.every((start, i) => !i || start - bookings[i - 1] >= 30 * 60000),
  );
  assert.deepEqual(plan.slotPage(candidates(task), history), {
    cards: [],
    last: true,
  });
});

test("A new search moves to other gaps, respects the clock and skips near matches to viewed cards", () => {
  const events = [event("09:50", "10:05"), event("10:55", "11:05")];
  const morning = candidates({ ...task, deadline: due("12:00") }, events);
  assert.deepEqual(
    morning.slice(0, 3).map((slot) => plan.slotClock(slot.start)),
    ["08:00", "10:05", "11:05"],
  );
  const first = candidates(task).slice(0, 3);
  const later = new Date(day + "T08:08:14");
  const page = plan.slotPage(plan.suggestSlot(task, day, [], [], later), [
    first,
  ]);
  assert.equal(page.cards.length, 3);
  assert(
    page.cards.every(
      (s) =>
        s.start >= +later &&
        first.every((old) => Math.abs(old.start - s.start) >= 30 * 60000),
    ),
  );
});

test("The first two pages prefer different dates and different parts of the day", () => {
  const all = candidates(task, [], null);
  const first = all.slice(0, 3);
  const second = all.slice(3, 6);
  assert.equal(new Set([...first, ...second].map((s) => s.day)).size, 6);
  const hours = [...first, ...second].map((s) => new Date(s.start).getHours());
  assert.equal(new Set(hours).size, 6);
  for (const page of [first, second]) {
    const periods = page
      .map(({ start }) => new Date(start).getHours())
      .map((hour) => (hour < 12 ? 0 : hour < 17 ? 1 : 2));
    assert.deepEqual(periods.sort(), [0, 1, 2]);
  }
});

test("A morning-only deadline on day two still leaves an afternoon and evening choice on day one", () => {
  const deadline = {
    kind: "datetime",
    at: new Date("2027-06-08T10:00").toISOString(),
  };
  const first = candidates({ ...task, deadline }, [], null).slice(0, 3);
  assert.equal(new Set(first.map((slot) => slot.day)).size, 2);
  assert(first.some((slot) => new Date(slot.start).getHours() >= 17));
  assert(
    first.some(
      (slot) =>
        new Date(slot.start).getHours() >= 12 &&
        new Date(slot.start).getHours() < 17,
    ),
  );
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
test("A partly elapsed meal or rest window cannot erase all of today's suggestions", () => {
  for (const clock of ["09:45:01", "14:35:10", "20:45:00", "21:15:00"]) {
    const current = new Date(day + "T" + clock);
    const slot = plan.suggestSlot(task, day, [], [], current).next().value;
    assert.ok(slot, clock);
    assert.equal(slot.start, Math.ceil(+current / 60000) * 60000);
    assert.ok(plan.isSlotAvailable(slot, task, [], [], current));
  }
  const breakfast = [event("08:00", "09:45")];
  assert.ok(
    plan.suggestSlot(task, day, [], breakfast, new Date(day + "T09:50")).next()
      .value,
  );
  // A meal still possible across the current minute must remain possible.
  const limited = [event("08:00", "09:30")];
  const result = plan.suggestSlot(
    task,
    day,
    [],
    limited,
    new Date(day + "T09:45"),
  );
  assert.equal(result.next().value.start, at("10:00"));
  const fragmented = Array.from({ length: 14 }, (_, i) => {
    const h = String(8 + i).padStart(2, "0");
    const m = String(45 - i).padStart(2, "0");
    return event(h + ":" + m, h + ":" + String(Number(m) + 1));
  });
  assert.ok(
    plan.suggestSlot(task, day, [], fragmented, new Date(day + "T21:02")).next()
      .value,
  );
});
test("A two-hour block including a break must start by 13:30 for a 15:30 deadline", () => {
  const settings = { work: 60, short: 5, long: 15 };
  const draft = { ...task, estimated_minutes: 115, deadline: due("15:30") };
  const slot = { day, start: at("13:30"), end: at("15:30") };
  const events = [event("12:45", "13:30")];
  assert.equal(
    plan.isSlotAvailable(slot, draft, [], events, now, settings),
    true,
  );
  assert.ok(
    [...plan.suggestSlot(draft, day, [], events, now, settings)].some(
      (s) => s.start === slot.start,
    ),
  );
  const late = { day, start: at("13:31"), end: at("15:31") };
  assert.equal(
    plan.isSlotAvailable(late, draft, [], events, now, settings),
    false,
  );
  assert.throws(() =>
    scheduling.confirmManualSlot([draft], draft, late, events, settings),
  );
  assert.throws(
    () =>
      scheduling.placeTask([draft], draft.id, day, "13:31", events, settings),
    /срока/,
  );
  const [booked] = scheduling.confirmManualSlot(
    [draft],
    draft,
    slot,
    events,
    settings,
  );
  assert.equal(Date.parse(booked.schedule_blocks[0].ends_at), at("15:30"));
  assert.throws(() =>
    scheduling.confirmManualSlot(
      [draft],
      draft,
      slot,
      [...events, event("14:00", "14:01")],
      settings,
    ),
  );
  assert.throws(() =>
    scheduling.confirmManualSlot([draft], draft, slot, events, {
      ...settings,
      short: 10,
    }),
  );
});
test("Completed tasks remain in history but do not reserve time or add daily load", () => {
  const [booked] = scheduling.placeTask([task], task.id, day, "08:00", []);
  const done = { ...booked, id: "done", completed: true };
  const large = {
    ...done,
    id: "large",
    estimated_minutes: 480,
    schedule_blocks: [],
  };
  const draft = { ...task, deadline: due("08:25") };
  const current = [done, large, draft];
  assert.equal(
    plan.suggestSlot(draft, day, current, [], now).next().value?.start,
    at("08:00"),
  );
  assert.equal(
    scheduling.manualGaps(draft, day, current, [])[0].end,
    at("08:25"),
  );
  scheduling.assertFree(at("08:00"), at("08:25"), current, []);
  scheduling.assertEventFree(event("08:00", "08:25"), current, []);
  const placed = scheduling.placeTask(current, draft.id, day, "08:00", []);
  assert.deepEqual(placed[0], done);
  assert.deepEqual(
    placed[2].schedule_blocks[0].starts_at,
    done.schedule_blocks[0].starts_at,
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
    plan.suggestSlot(task, day, [], [], new Date(day + "T21:36")).next().done,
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

test("Only local starts still ahead are available, including when a form was left open", () => {
  const instant = new Date(at("09:14") + 30_000);
  const changes = [
    event("07:00", "08:10"),
    event("10:00", "10:30", { id: "later" }),
  ];
  const gaps = scheduling.manualGaps(
    task,
    day,
    [],
    changes,
    undefined,
    instant,
  );
  assert.deepEqual(
    gaps.map((gap) => gap.start),
    [at("09:15"), at("10:30")],
  );
  assert.deepEqual(
    scheduling.manualGaps(task, "2027-06-06", [], [], undefined, instant),
    [],
  );
  const first = plan.suggestSlot(task, day, [], changes, instant).next().value;
  assert.equal(first.start, at("09:15"));
  assert.equal(plan.isSlotAvailable(first, task, [], changes, instant), true);
  const after = new Date(at("09:15") + 100);
  assert.equal(plan.isSlotAvailable(first, task, [], changes, after), false);
  assert.throws(
    () =>
      scheduling.confirmManualSlot(
        [task],
        task,
        first,
        changes,
        undefined,
        after,
      ),
    /Промежуток/,
  );
  const place = (date, time, draft = task) =>
    scheduling.placeTask([draft], draft.id, date, time, [], undefined, instant);
  assert.throws(() => place("2027-06-06", null), /прошлом/);
  assert.throws(
    () => place(day, "09:14", { ...task, estimated_minutes: null }),
    /прошлом/,
  );
  assert.throws(() => place(day, "08:59"), /прошлом/);
  assert.equal(place(day, null)[0].planned_date, day);
  assert.equal(place(day, "09:15")[0].schedule_blocks.length, 1);
  assert.equal(place("2027-06-08", "00:00")[0].schedule_blocks.length, 1);
  assert.deepEqual(
    scheduling.manualGaps(
      task,
      day,
      [],
      [],
      undefined,
      new Date(at("23:59") + 1),
    ),
    [],
  );
});

test("A single excluded occurrence frees only its own interval in both planning modes", () => {
  for (const [extra, next] of [
    [{ weekly: true, date: "2027-05-31" }, "2027-06-14"],
    [{ yearly: true, date: "2026-06-07" }, "2028-06-07"],
  ]) {
    const series = event("09:00", "10:30", extra);
    const events = scheduling.removeEvent([series], series.id, day, "one");
    assert.equal(scheduling.occursOn(events[0], series.date), true);
    assert.equal(scheduling.occursOn(events[0], day), false);
    assert.equal(scheduling.occursOn(events[0], next), true);
    assert.equal(scheduling.occursOn(series, day), true);
    assert.throws(
      () => scheduling.removeEvent(events, series.id, day, "one"),
      /изменилось/,
    );
    const slot = { day, start: at("09:00"), end: at("09:25") };
    assert.equal(plan.isSlotAvailable(slot, task, [], [series], now), false);
    assert.equal(plan.isSlotAvailable(slot, task, [], events, now), true);
    assert.doesNotThrow(() =>
      scheduling.confirmManualSlot([task], task, slot, events),
    );
    assert.throws(
      () => scheduling.placeTask([task], task.id, next, "09:00", events),
      /занято/,
    );
    const single = event("09:05", "10:00", { id: "new" });
    assert.doesNotThrow(() => scheduling.assertEventFree(single, [], events));
    assert.throws(
      () =>
        scheduling.assertEventFree(
          { ...single, weekly: series.weekly, yearly: series.yearly },
          [],
          events,
        ),
      /пересекаются/,
    );
    assert.deepEqual(
      scheduling.removeEvent(events, series.id, next, "all"),
      [],
    );
  }
});
