import { localDay, localDateTime } from "../../shared/time.ts";
import type { Task } from "../tasks/types.ts";
import { calendarMinutes, defaults, type Durations } from "../timer/pomodoro.ts";
import {
  deadlineLimit,
  earliestStart,
  eventInterval,
  freeGaps,
  occursOn,
  taskIntervals,
  type FixedEvent,
  type Span,
} from "./scheduling.ts";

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
  const open = at(limits.opens);
  const earliest = Math.max(open, earliestStart(now));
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
    if (other.id === task.id || other.completed) continue;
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

  // A meal or rest may have already happened, or span the current minute.
  // Only the new task needs to start in the future.
  const gaps = freeGaps(open, close, busy);
  const reversedGaps = [...gaps].reverse();
  const meals = limits.meals
    .map((meal) => ({
      start: at(meal.from),
      end: at(meal.to),
      duration: meal.minutes * minute,
    }))
    .filter(
      (meal) =>
        meal.start >= +now ||
        gaps.some(
          (gap) =>
            Math.min(gap.end, meal.end) - Math.max(gap.start, meal.start) >=
            meal.duration,
        ),
    );
  const rest = {
    start: open,
    end: close,
    duration: limits.restMinutes * minute,
  };
  const reservations = Array.from({ length: meals.length + 1 }, (_, i) => [
    ...meals.slice(0, i),
    rest,
    ...meals.slice(i),
  ]);
  // Late today an already fragmented day may no longer contain a full
  // rest hour even without this task. Never drop a still feasible break.
  if (
    +now > close - rest.duration &&
    !reservations.some((jobs) => Number.isFinite(pack(jobs, gaps, open, false)))
  )
    reservations.push(meals);

  // Meals have chronologically ordered, disjoint windows. Try every position
  // for the independent rest and every split around the proposed work block.
  for (const jobs of reservations) {
    for (let split = 0; split <= jobs.length; split++) {
      const before = Math.max(
        earliest,
        pack(jobs.slice(0, split), gaps, open, false),
      );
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

const minimumSpacing = 30 * minute;
const preferredSpacing = 60 * minute;

type Candidate = {
  slot: Slot;
  range: Span;
  period: "morning" | "afternoon" | "evening";
  localTime: number;
};

function sampleDay({ day, duration, ranges }: ReturnType<typeof feasibleDay>) {
  const choices: Candidate[] = [];
  let earliest = -Infinity;
  for (const range of ranges) {
    let start = Math.max(range.start, earliest);
    while (start <= range.end) {
      const date = new Date(start);
      const hour = date.getHours();
      choices.push({
        slot: { day, start, end: start + duration },
        range,
        period: hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening",
        localTime: (hour * 60 + date.getMinutes()) * minute,
      });
      earliest = start + minimumSpacing;
      start +=
        start + preferredSpacing <= range.end
          ? preferredSpacing
          : minimumSpacing;
    }
  }
  return choices;
}

// Give the least flexible days first choice of a time of day. Within a day,
// prefer another free gap and avoid repeating the previous page's hours.
function choosePage(days: Candidate[][], previous: Candidate[]) {
  const selected: Candidate[] = [];
  const periods = new Set<Candidate["period"]>();
  const ranges = new Set<Span>();
  const flexibility = (choices: Candidate[]) =>
    new Set(choices.map((c) => c.period)).size;
  const order = [...days].sort((a, b) => flexibility(a) - flexibility(b));
  const similarTime = (page: Candidate[], candidate: Candidate) =>
    page.some(
      (other) =>
        Math.abs(other.localTime - candidate.localTime) < minimumSpacing,
    );
  // Compare in order: period, free gap, clock time on this and the previous page.
  const penalty = (candidate: Candidate) =>
    Number(periods.has(candidate.period)) * 8 +
    Number(ranges.has(candidate.range)) * 4 +
    Number(similarTime(selected, candidate)) * 2 +
    Number(similarTime(previous, candidate));

  while (selected.length < 3) {
    // Take one per day first. For a shorter horizon the remaining choices
    // compete across days, so a morning-only day cannot crowd out an evening.
    const choices = order.shift() ?? days.flat();
    if (!choices.length) break;
    const choice = choices.reduce((best, candidate) =>
      penalty(candidate) < penalty(best) ? candidate : best,
    );
    const pool = days.find((day) => day.includes(choice))!;
    pool.splice(pool.indexOf(choice), 1);
    selected.push(choice);
    periods.add(choice.period);
    ranges.add(choice.range);
  }
  return selected;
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
  const remaining: Candidate[][] = [];
  let previous: Candidate[] = [];
  // Visit distinct days before cycling back to other times on the same dates.
  while (true) {
    const days: Candidate[][] = [];
    while (days.length < 3) {
      const next = ranked.next();
      if (next.done) break;
      days.push(sampleDay(next.value));
    }
    days.push(...remaining.splice(0, 3 - days.length));
    if (!days.length) return;
    const priority = days.map((choices) => choices[0].slot.day);
    const page = choosePage(days, previous);
    previous = page;
    remaining.push(...days.filter((choices) => choices.length));
    // Preserve the load ranking even when a constrained day picked first.
    page.sort(
      (a, b) => priority.indexOf(a.slot.day) - priority.indexOf(b.slot.day),
    );
    for (const choice of page) yield choice.slot;
  }
}

export function slotPage(slots: Iterable<Slot>, history: Slot[][] = []) {
  const seen = history.flat();
  const cards: Slot[] = [];
  for (const slot of slots) {
    // A live search may start a few minutes later than the original search.
    if (
      seen.some(
        (previous) => Math.abs(previous.start - slot.start) < minimumSpacing,
      )
    )
      continue;
    if (cards.length === 3) return { cards, last: false };
    cards.push(slot);
  }
  return { cards, last: true };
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
