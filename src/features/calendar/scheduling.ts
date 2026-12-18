import { textCharacters, titleLimit } from "../../shared/textLimits.ts";
import type { Task } from "../tasks/types.ts";
import { deadlineAt, exactDeadline, isLocalDate } from "../tasks/taskDates.ts";
import { calendarMinutes, defaults, type Durations } from "../timer/pomodoro.ts";
import { localDay, localDateTime } from "../../shared/time.ts";
import type { Slot } from "./smartPlanning.ts";

export interface FixedEvent {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  weekly: boolean;
  yearly?: boolean;
  excludedDates?: string[];
}
export const EVENTS_KEY = "study-planner.events.v1";
export function validateEvent(event: FixedEvent, existingTitle?: string) {
  if (
    !event.id ||
    !event.title.trim() ||
    !isLocalDate(event.date) ||
    typeof event.weekly !== "boolean" ||
    (event.yearly !== undefined && typeof event.yearly !== "boolean") ||
    (event.weekly && event.yearly) ||
    (event.excludedDates !== undefined &&
      (!Array.isArray(event.excludedDates) ||
        !event.excludedDates.every(isLocalDate))) ||
    typeof event.start !== "string" ||
    typeof event.end !== "string"
  )
    throw new Error("Проверьте название и дату события.");
  if (
    event.title !== existingTitle &&
    textCharacters(event.title).length > titleLimit
  )
    throw new Error(
      `Название события должно содержать не более ${titleLimit} символов.`,
    );
  if (event.start) exactDeadline(event.date, event.start);
  if (event.end) exactDeadline(event.date, event.end);
  if (event.start && event.end && event.end <= event.start)
    throw new Error("Окончание должно быть позже начала в тот же день.");
}
export function loadEvents(storage: Pick<Storage, "getItem">): FixedEvent[] {
  const raw = storage.getItem(EVENTS_KEY);
  if (raw === null) return [];
  const data = JSON.parse(raw);
  if (data.version !== 1 || !Array.isArray(data.events))
    throw new Error("Не удалось прочитать события. Данные не изменены.");
  const ids = new Set();
  for (const event of data.events) {
    validateEvent(event, event.title);
    if (ids.has(event.id)) throw new Error("Повтор ID события.");
    ids.add(event.id);
  }
  return data.events;
}
export function saveEvents(
  storage: Pick<Storage, "setItem" | "getItem">,
  events: FixedEvent[],
) {
  // Older calendars can contain longer titles. Preserve these when editing other events.
  const stored = new Map(
    loadEvents(storage).map((event) => [event.id, event.title]),
  );
  for (const event of events) validateEvent(event, stored.get(event.id));
  storage.setItem(EVENTS_KEY, JSON.stringify({ version: 1, events }));
}
export function occursOn(event: FixedEvent, day: string) {
  if (day < event.date || event.excludedDates?.includes(day)) return false;
  if (event.yearly) return day.slice(5) === event.date.slice(5);
  if (event.weekly)
    return (
      new Date(`${day}T12:00`).getDay() ===
      new Date(`${event.date}T12:00`).getDay()
    );
  return day === event.date;
}
export function removeEvent(
  events: FixedEvent[],
  id: string,
  day: string,
  scope: "one" | "all",
) {
  const event = events.find((item) => item.id === id);
  if (!event || !isLocalDate(day) || !occursOn(event, day))
    throw new Error("Событие уже изменилось. Откройте его заново.");
  if (scope === "all" || !(event.weekly || event.yearly))
    return events.filter((item) => item.id !== id);
  return events.map((item) =>
    item.id === id
      ? { ...item, excludedDates: [...(item.excludedDates ?? []), day] }
      : item,
  );
}
export function eventTimeLabel(event: FixedEvent) {
  if (event.start && event.end) return `${event.start} – ${event.end}`;
  if (event.start) return `с ${event.start}`;
  if (event.end) return `до ${event.end}`;
  return "";
}
function shareOccurrence(a: FixedEvent, b: FixedEvent) {
  if (!a.weekly && !a.yearly) return occursOn(b, a.date);
  if (!b.weekly && !b.yearly) return occursOn(a, b.date);
  // An annual date eventually falls on every weekday, including February 29.
  if (a.weekly !== b.weekly) return true;
  // Finite exceptions cannot prevent two matching series overlapping later.
  return a.weekly
    ? new Date(a.date + "T12:00").getDay() ===
        new Date(b.date + "T12:00").getDay()
    : a.date.slice(5) === b.date.slice(5);
}
export function eventInterval(event: FixedEvent, day: string) {
  if (!event.start || !event.end || !occursOn(event, day)) return null;
  return {
    start: new Date(`${day}T${event.start}`).getTime(),
    end: new Date(`${day}T${event.end}`).getTime(),
  };
}
const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b;
export const deadlineLimit = (task: Pick<Task, "deadline">) =>
  task.deadline
    ? deadlineAt(task.deadline) + (task.deadline.kind === "date" ? 1 : 0)
    : Infinity;

export function taskIntervals(task: Task) {
  if (task.planned_date && task.planned_start) {
    const start = Date.parse(task.planned_date + "T" + task.planned_start);
    // A known start is a point appointment, with no invented duration in storage.
    return [{ start, end: start + 1 }];
  }
  return task.schedule_blocks.map((block) => ({
    start: Date.parse(block.starts_at),
    end: Date.parse(block.ends_at),
  }));
}
export type Span = { start: number; end: number };

// Inputs have minute precision. A partially elapsed minute cannot be booked.
export const earliestStart = (now: Date) => Math.ceil(+now / 60_000) * 60_000;

export function assertUpcoming(day: string, start?: number, now = new Date()) {
  if (day < localDay(now) || (start !== undefined && start < +now))
    throw new Error(
      "Нельзя разместить задачу в прошлом. Выберите другую дату или время.",
    );
}

// Both planning modes pass occupied intervals sorted by start.
export function freeGaps(start: number, end: number, busy: Span[]) {
  const gaps: Span[] = [];
  for (const span of busy) {
    if (span.start >= end) break;
    if (span.start > start) gaps.push({ start, end: span.start });
    start = Math.max(start, span.end);
  }
  if (start < end) gaps.push({ start, end });
  return gaps;
}

export function manualGaps(
  task: Task,
  day: string,
  tasks: Task[],
  events: FixedEvent[],
  settings: Durations = defaults,
  now = new Date(),
) {
  if (!task.estimated_minutes) return [];
  const midnight = new Date(day + "T00:00");
  const tomorrow = new Date(midnight);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const end = Math.min(+tomorrow, deadlineLimit(task));
  const busy = tasks
    .filter((item) => item.id !== task.id && !item.completed)
    .flatMap(taskIntervals);
  for (const event of events) {
    const interval = eventInterval(event, day);
    if (interval) busy.push(interval);
  }
  busy.sort((a, b) => a.start - b.start);
  const minute = 60_000;
  const length = calendarMinutes(task.estimated_minutes, settings) * minute;
  return freeGaps(Math.max(+midnight, earliestStart(now)), end, busy)
    .map(({ start, end }) => ({
      // Start-only appointments reserve a point. Offer the next whole minute.
      start: Math.ceil(start / minute) * minute,
      end: Math.floor(end / minute) * minute,
    }))
    .filter((gap) => gap.end - gap.start >= length);
}

// Re-read the same constraints at confirmation, including the current break lengths.
export function confirmManualSlot(
  tasks: Task[],
  task: Task,
  slot: Slot,
  events: FixedEvent[],
  settings: Durations = defaults,
  now = new Date(),
) {
  const length =
    calendarMinutes(task.estimated_minutes ?? 0, settings) * 60_000;
  const fits = manualGaps(task, slot.day, tasks, events, settings, now).some(
    (gap) => slot.start >= gap.start && slot.end <= gap.end,
  );
  if (
    !fits ||
    !length ||
    slot.start % 60_000 ||
    slot.end !== slot.start + length
  )
    throw new Error(
      "Промежуток больше не подходит. Проверьте расписание и время начала.",
    );
  return placeTask(
    tasks,
    task.id,
    slot.day,
    localDateTime(new Date(slot.start)).slice(11),
    events,
    settings,
    now,
  );
}

export function assertFree(
  start: number,
  end: number,
  tasks: Task[],
  events: FixedEvent[],
  excludeTask?: string,
) {
  if (
    tasks.some(
      (task) =>
        task.id !== excludeTask &&
        !task.completed &&
        taskIntervals(task).some((block) =>
          overlaps(start, end, block.start, block.end),
        ),
    )
  )
    throw new Error("Это время занято другой задачей. Выберите другое место.");
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  while (cursor.getTime() < end) {
    const day = localDay(cursor);
    if (
      events.some((event) => {
        const interval = eventInterval(event, day);
        return interval && overlaps(start, end, interval.start, interval.end);
      })
    )
      throw new Error(
        "Это время занято фиксированным событием. Выберите другое место.",
      );
    cursor.setDate(cursor.getDate() + 1);
  }
}
export function assertTaskTime(
  task: Task,
  tasks: Task[],
  events: FixedEvent[],
) {
  for (const { start, end } of taskIntervals(task)) {
    if ((task.planned_start ? start : end) > deadlineLimit(task))
      throw new Error(
        "Нельзя разместить задачу после срока выполнения: задача закончится позже установленного срока.",
      );
    assertFree(start, end, tasks, events, task.id);
  }
}

export function restorePlacement(
  tasks: Task[],
  id: string,
  events: FixedEvent[],
  now = new Date(),
) {
  const task = tasks.find((item) => item.id === id);
  const previous = task?.previous_placement;
  if (!task || !previous || task.planned_date !== null)
    throw new Error("Прежнее размещение уже изменилось.");
  const restored = {
    ...task,
    planned_date: previous.planned_date,
    planned_start: previous.planned_start,
    day_tail_order: previous.day_tail_order,
    schedule_blocks: previous.schedule_blocks,
    previous_placement: undefined,
  };
  if (
    restored.deadline &&
    restored.planned_date > localDay(new Date(deadlineAt(restored.deadline)))
  )
    throw new Error("Прежняя дата позже срока выполнения.");
  assertUpcoming(restored.planned_date, undefined, now);
  for (const { start } of taskIntervals(restored))
    assertUpcoming(restored.planned_date, start, now);
  assertTaskTime(restored, tasks, events);
  return tasks.map((item) => (item.id === id ? restored : item));
}

export function placeTask(
  tasks: Task[],
  id: string,
  day: string,
  time: string | null,
  events: FixedEvent[],
  settings: Durations = defaults,
  now = new Date(),
): Task[] {
  const task = tasks.find((task) => task.id === id);
  if (!task) throw new Error("Задача уже удалена.");
  if (!isLocalDate(day)) throw new Error("Выберите дату.");
  assertUpcoming(day, undefined, now);
  let schedule_blocks: Task["schedule_blocks"] = [];
  let planned_start: string | undefined;
  if (time) {
    const exact = exactDeadline(day, time);
    const start = Date.parse(exact.kind === "datetime" ? exact.at : "");
    assertUpcoming(day, start, now);
    const end =
      start + calendarMinutes(task.estimated_minutes ?? 0, settings) * 60000;
    if (!Number.isFinite(end) || !Number.isFinite(new Date(end).getTime()))
      throw new Error("Слишком большая длительность.");
    // An interval ending exactly at next midnight still fits a date-only deadline.
    if (
      end > deadlineLimit(task) ||
      (task.deadline?.kind === "date" && day > task.deadline.date)
    )
      throw new Error(
        "Нельзя разместить задачу после срока выполнения: задача закончится позже установленного срока.",
      );
    assertFree(start, Math.max(start + 1, end), tasks, events, id);
    if (!task.estimated_minutes) planned_start = time;
    else
      schedule_blocks = [
        {
          id: task.schedule_blocks[0]?.id ?? crypto.randomUUID(),
          starts_at: new Date(start).toISOString(),
          ends_at: new Date(end).toISOString(),
        },
      ];
  } else if (
    task.deadline &&
    day >
      (task.deadline.kind === "date"
        ? task.deadline.date
        : localDay(new Date(task.deadline.at)))
  ) {
    throw new Error("Нельзя разместить задачу после срока выполнения");
  }
  const day_tail_order =
    !time && task.planned_date === null
      ? tasks.reduce(
          (last, item) =>
            item.planned_date === day
              ? Math.max(last, item.day_tail_order ?? 0)
              : last,
          0,
        ) + 1
      : undefined;
  return tasks.map((item) =>
    item.id === id
      ? {
          ...item,
          planned_date: day,
          planned_start,
          schedule_blocks,
          day_tail_order,
          previous_placement: undefined,
        }
      : item,
  );
}
export function assertEventFree(
  event: FixedEvent,
  tasks: Task[],
  others: FixedEvent[],
  existingTitle?: string,
) {
  validateEvent(event, existingTitle);
  if (!event.start || !event.end) return;
  // Task blocks are finite; check each occurrence they can overlap, including midnight crossings.
  for (const task of tasks) {
    if (task.completed) continue;
    for (const block of taskIntervals(task)) {
      const cursor = new Date(block.start);
      cursor.setHours(0, 0, 0, 0);
      while (cursor.getTime() < block.end) {
        const day = localDay(cursor);
        const interval = eventInterval(event, day);
        if (
          interval &&
          overlaps(interval.start, interval.end, block.start, block.end)
        )
          throw new Error(
            "Событие пересекается с задачей. Выберите другое время.",
          );
        cursor.setDate(cursor.getDate() + 1);
      }
    }
  }
  for (const other of others) {
    if (
      other.start &&
      other.end &&
      shareOccurrence(event, other) &&
      event.start < other.end &&
      other.start < event.end
    )
      throw new Error("События пересекаются. Выберите другое время.");
  }
}

export { suggestSlot } from "./smartPlanning.ts";
