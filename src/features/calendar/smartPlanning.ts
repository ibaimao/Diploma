import { localDay, localDateTime } from "../../shared/time";
import type { Task } from "../tasks/types";
import { calendarMinutes, defaults, type Durations } from "../timer/pomodoro";
import {
  deadlineLimit,
  eventInterval,
  occursOn,
  taskIntervals,
  type FixedEvent,
} from "./scheduling";

const minute = 60_000;
export const planningLimits = {
  opens: 8 * 60,
  closes: 22 * 60,
  dailyMinutes: 480,
  horizonDays: 14,
  meals: [
    { from: 480, to: 600, minutes: 30 },
    { from: 720, to: 900, minutes: 45 },
    { from: 1080, to: 1260, minutes: 30 },
  ],
  restMinutes: 60,
  weights: { urgency: 0.4, importance: 0.35, risk: 0.25 },
};
type Limits = typeof planningLimits;
type Span = { start: number; end: number };
type Reservation = Span & { duration: number };
export type Slot = Span & { day: string };
const importance = { high: 1, medium: 2 / 3, low: 1 / 3, none: 0 };
export const slotClock = (at: number) =>
  localDateTime(new Date(at)).slice(11, 16);

function merge(spans: Span[]) {
  const result: Span[] = [];
  for (const span of spans.sort((a, b) => a.start - b.start)) {
    const tail = result.at(-1);
    if (tail && span.start <= tail.end) tail.end = Math.max(tail.end, span.end);
    else result.push({ ...span });
  }
  return result;
}
function freeGaps(start: number, end: number, busy: Span[]) {
  const gaps: Span[] = [];
  for (const span of busy) {
    if (span.start >= end) break;
    if (span.start > start) gaps.push({ start, end: span.start });
    start = Math.max(start, span.end);
  }
  if (start < end) gaps.push({ start, end });
  return gaps;
}

// Pack each reservation as early as possible before a candidate (or as late
// as possible after it). Moving it closer to the boundary cannot improve fit.
function pack(
  jobs: Reservation[],
  gaps: Span[],
  boundary: number,
  backwards: boolean,
) {
  for (const job of jobs) {
    let placed = false;
    for (const gap of gaps) {
      const lo = Math.max(
        job.start,
        gap.start,
        backwards ? -Infinity : boundary,
      );
      const hi = Math.min(job.end, gap.end, backwards ? boundary : Infinity);
      if (hi - lo < job.duration) continue;
      boundary = backwards ? hi - job.duration : lo + job.duration;
      placed = true;
      break;
    }
    if (!placed) return backwards ? -Infinity : Infinity;
  }
  return boundary;
}

// Both search and final confirmation use these exact inclusive ranges of
// feasible minute starts. Keep ranges compressed even for a distant deadline.
export function feasibleDay(
  task: Task,
  day: string,
  tasks: Task[],
  events: FixedEvent[],
  now: Date,
  settings: Durations = defaults,
  limits: Limits = planningLimits,
) {
  const at = (minutes: number) => {
    const date = new Date(day + "T00:00");
    date.setHours(0, minutes, 0, 0);
    return date.getTime();
  };
  const midnight = at(0),
    tomorrow = at(1440);
  const earliest = Math.max(
    at(limits.opens),
    Math.ceil(+now / minute) * minute,
  );
  const close = at(limits.closes);
  const duration =
    calendarMinutes(task.estimated_minutes ?? 0, settings) * minute;
  const lastEnd = Math.min(close, deadlineLimit(task));
  const ranges: Span[] = [];
  let load = 0;
  if (!duration || earliest + duration > lastEnd)
    return { day, load, ranges, duration };

  const occupied: Span[] = [];
  for (const other of tasks) {
    if (other.id === task.id) continue;
    occupied.push(...taskIntervals(other));
    if (
      other.planned_date === day &&
      !other.schedule_blocks.length &&
      other.estimated_minutes
    )
      load += calendarMinutes(other.estimated_minutes, settings);
  }
  for (const event of events) {
    const interval = eventInterval(event, day);
    if (interval) occupied.push(interval);
    else if ((event.start || event.end) && occursOn(event, day)) {
      // Protect the one known boundary without guessing the event's length.
      const at = Date.parse(day + "T" + (event.start || event.end));
      occupied.push(
        event.start ? { start: at, end: at + 1 } : { start: at - 1, end: at },
      );
    }
  }
  const busy = merge(
    occupied.filter((span) => span.end > midnight && span.start < tomorrow),
  );
  load += busy.reduce(
    (total, span) =>
      total +
      Math.floor(
        (Math.min(tomorrow, span.end) - Math.max(midnight, span.start)) /
          minute,
      ),
    0,
  );
  if (load + duration / minute > limits.dailyMinutes)
    return { day, load, ranges, duration };

  const gaps = freeGaps(earliest, close, busy);
  const reversedGaps = [...gaps].reverse();
  const meals = limits.meals
    .map((meal) => ({
      start: at(meal.from),
      end: at(meal.to),
      duration: meal.minutes * minute,
    }))
    .filter((meal) => meal.end > +now);
  const rest = {
    start: earliest,
    end: close,
    duration: limits.restMinutes * minute,
  };

  // Meals have chronologically ordered, disjoint windows. Try every position
  // for the independent rest and every split around the proposed work block.
  for (let i = 0; i <= meals.length; i++) {
    const jobs = [...meals.slice(0, i), rest, ...meals.slice(i)];
    for (let split = 0; split <= jobs.length; split++) {
      const before = pack(jobs.slice(0, split), gaps, earliest, false);
      const after = pack(
        jobs.slice(split).reverse(),
        reversedGaps,
        close,
        true,
      );
      if (before + duration > after) continue;
      for (const gap of gaps) {
        const start = Math.ceil(Math.max(before, gap.start) / minute) * minute;
        const end =
          Math.floor((Math.min(after, gap.end, lastEnd) - duration) / minute) *
          minute;
        if (start <= end) ranges.push({ start, end });
      }
    }
  }
  return { day, load, duration, ranges: merge(ranges) };
}

export function isSlotAvailable(
  slot: Slot,
  task: Task,
  tasks: Task[],
  events: FixedEvent[],
  now: Date,
  settings: Durations = defaults,
  limits: Limits = planningLimits,
) {
  const { ranges, duration } = feasibleDay(
    task,
    slot.day,
    tasks,
    events,
    now,
    settings,
    limits,
  );
  return (
    slot.start % minute === 0 &&
    slot.start + duration === slot.end &&
    ranges.some((range) => range.start <= slot.start && slot.start <= range.end)
  );
}

export function* suggestSlot(
  task: Task,
  day: string | null,
  tasks: Task[],
  events: FixedEvent[],
  now: Date,
  settings: Durations = defaults,
  limits: Limits = planningLimits,
): Generator<Slot> {
  if (
    !task.estimated_minutes ||
    calendarMinutes(task.estimated_minutes, settings) > limits.dailyMinutes
  )
    return;
  const cursor = new Date((day ?? localDay(now)) + "T12:00");
  const horizon = new Date(cursor);
  horizon.setDate(horizon.getDate() + limits.horizonDays - 1);
  const last =
    day ??
    (task.deadline?.kind === "date"
      ? task.deadline.date
      : localDay(task.deadline ? new Date(task.deadline.at) : horizon));
  // A day in the lightest load band can be returned immediately. Keep the
  // remaining days as dates by band, so distant deadlines need no list of slots.
  const comparable = 10 + 20 * importance[task.priority];
  function* rankedDays() {
    const deferred = new Map<number, string[]>();
    while (localDay(cursor) <= last) {
      const date = localDay(cursor);
      const result = feasibleDay(
        task,
        date,
        tasks,
        events,
        now,
        settings,
        limits,
      );
      if (result.ranges.length) {
        const band = Math.floor(result.load / comparable);
        if (!band) yield result;
        else {
          const dates = deferred.get(band) ?? [];
          dates.push(date);
          deferred.set(band, dates);
        }
      }
      if (date === last) break;
      cursor.setDate(cursor.getDate() + 1);
    }
    for (const band of [...deferred.keys()].sort((a, b) => a - b))
      for (const date of deferred.get(band)!)
        yield feasibleDay(task, date, tasks, events, now, settings, limits);
  }
  const ranked = rankedDays();
  const days: ReturnType<typeof feasibleDay>[] = [];
  while (days.length < 3) {
    const next = ranked.next();
    if (next.done) break;
    days.push(next.value);
  }
  const first: Slot[] = [];
  const take = (day: string, start: number, duration: number) => {
    if (first.length < 3 && !first.some((slot) => slot.start === start))
      first.push({ day, start, end: start + duration });
  };
  for (const d of days.slice(0, 3)) take(d.day, d.ranges[0].start, d.duration);
  for (const d of days) {
    if (first.length === 3) break;
    for (const r of d.ranges) take(d.day, r.start, d.duration);
  }
  for (const d of days) {
    if (first.length === 3) break;
    for (const r of d.ranges) {
      for (
        let start = r.start;
        start <= r.end && first.length < 3;
        start += d.duration
      )
        take(d.day, start, d.duration);
    }
  }
  yield* first;
  function* remainingDays() {
    yield* days;
    yield* ranked;
  }
  for (const d of remainingDays())
    for (const r of d.ranges)
      for (let start = r.start; start <= r.end; start += minute)
        if (!first.some((slot) => slot.start === start))
          yield { day: d.day, start, end: start + d.duration };
}

// For a batch, score tasks first, then reserve each selected interval before
// considering the next task. Confirmed slots in the input remain untouched.
export function suggestForTasks(
  queue: Task[],
  existing: Task[],
  events: FixedEvent[],
  now: Date,
  settings: Durations = defaults,
  limits: Limits = planningLimits,
) {
  const weight = limits.weights;
  const score = (task: Task) => {
    const remaining = Math.max(1, (deadlineLimit(task) - +now) / minute);
    const urgency = 1 / (1 + remaining / 1440);
    const risk = Math.min(
      1,
      calendarMinutes(task.estimated_minutes ?? 0, settings) / remaining,
    );
    return (
      weight.urgency * urgency +
      weight.importance * importance[task.priority] +
      weight.risk * risk
    );
  };
  const reservations = [...existing];
  const result = new Map<string, Slot>();
  for (const task of [...queue].sort((a, b) => score(b) - score(a))) {
    const confirmed = reservations.find((item) => item.id === task.id);
    if (
      task.completed ||
      task.planned_start ||
      task.schedule_blocks.length ||
      confirmed?.completed ||
      confirmed?.planned_start ||
      confirmed?.schedule_blocks.length
    )
      continue;
    const slot = suggestSlot(
      task,
      task.planned_date,
      reservations,
      events,
      now,
      settings,
      limits,
    ).next().value;
    if (!slot) continue;
    result.set(task.id, slot);
    const reserved = {
      ...task,
      planned_date: slot.day,
      schedule_blocks: [
        {
          id: task.id,
          starts_at: new Date(slot.start).toISOString(),
          ends_at: new Date(slot.end).toISOString(),
        },
      ],
    };
    const index = reservations.findIndex((item) => item.id === task.id);
    if (index < 0) reservations.push(reserved);
    else reservations[index] = reserved;
  }
  return result;
}
