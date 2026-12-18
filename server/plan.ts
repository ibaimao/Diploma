import type { Plan, PlanChange } from "../src/shared/plan.ts";
import type { GameAction } from "../src/shared/game.ts";
import { parseTasks } from "../src/features/tasks/taskStorage.ts";
import { loadEvents } from "../src/features/calendar/scheduling.ts";
import { defaults, validMinutes } from "../src/features/timer/pomodoro.ts";
import { AccountError } from "./account-http.ts";
import { updateTimer } from "./plan-timer.ts";

export interface StoredPlan extends Plan {
  removedTasks: string[];
  removedEvents: string[];
}
export interface PlanRow {
  revision: number;
  state: StoredPlan;
  lastWrite?: string;
}
export function emptyPlan(step: string): StoredPlan {
  return {
    tasks: [],
    events: [],
    minutes: null,
    timer: null,
    lesson: { step, examples: null },
    removedTasks: [],
    removedEvents: [],
  };
}
export function view(row: PlanRow, now: number) {
  const { tasks, events, minutes, timer, lesson } = row.state;
  return {
    revision: row.revision,
    lastWrite: row.lastWrite,
    plan: { tasks, events, minutes, timer, lesson },
    serverTime: now,
  };
}
export function verifyOwner(body: Record<string, unknown>, id: string) {
  if (body.id !== id)
    throw new AccountError(403, "Аккаунт изменился. Обновите страницу.");
}
export const stalePlan = () =>
  new AccountError(
    409,
    "План изменён на другом устройстве. Загрузите актуальную версию.",
  );
function invalid(): never {
  throw new AccountError(400, "Проверьте данные планировщика.");
}
function validate(patch: PlanChange) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) invalid();
  const { tasks, events, lesson, minutes } = patch;
  try {
    if (tasks !== undefined) parseTasks(tasks);
    if (events !== undefined) {
      loadEvents({ getItem: () => JSON.stringify({ version: 1, events }) });
      if (events.some((e) => typeof e.id !== "string")) invalid();
    }
    if (
      minutes !== undefined &&
      (!minutes ||
        !validMinutes(minutes.work, "work") ||
        !validMinutes(minutes.short, "short") ||
        !validMinutes(minutes.long, "long"))
    )
      invalid();
    if (lesson !== undefined) {
      if (
        !lesson ||
        typeof lesson.step !== "string" ||
        !/^[a-z][a-z0-9-]{0,47}$/.test(lesson.step)
      )
        invalid();
      if (lesson.examples !== null) {
        if (typeof lesson.examples !== "string") invalid();
        const data = JSON.parse(lesson.examples);
        parseTasks(data.tasks);
        loadEvents({
          getItem: () => JSON.stringify({ version: 1, events: data.events }),
        });
        if (!data.ids || typeof data.ids !== "object") invalid();
      }
    }
  } catch {
    invalid();
  }
}
function merge<T extends { id: string }>(
  current: T[],
  incoming: T[],
  removed: string[],
  importing: boolean,
) {
  const known = new Set([...current.map((t) => t.id), ...removed]);
  const additions = incoming.filter((t) => !known.has(t.id));
  if (importing) return { rows: [...current, ...additions], additions };
  const ids = new Set(incoming.map((t) => t.id));
  if (removed.some((id) => ids.has(id))) throw stalePlan();
  for (const item of current) if (!ids.has(item.id)) removed.push(item.id);
  return { rows: incoming, additions };
}

// Reduce a validated change under a revision check. The client cannot write
// history, the stopwatch, deletion markers, rewards or a wallet.
export function changePlan(
  row: PlanRow,
  body: Record<string, unknown>,
  now: number,
) {
  const { revision, write } = body;
  if (revision !== row.revision) throw stalePlan();
  if (typeof write !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(write))
    invalid();
  const patch = body.patch as PlanChange;
  validate(patch);
  const state = row.state;
  const previous = state.minutes ?? defaults;
  const importing = patch.importing === true;
  const actions: GameAction[] = [];
  if (patch.tasks) {
    const was = new Map(state.tasks.map((t) => [t.id, t.actual_minutes]));
    const merged = merge(
      state.tasks,
      patch.tasks,
      state.removedTasks,
      importing,
    );
    state.tasks = merged.rows;
    if (!importing) {
      if (merged.additions.length > 1) invalid();
      for (const task of merged.additions)
        actions.push({ type: "create", task: task.id });
      for (const task of state.tasks)
        task.actual_minutes = was.get(task.id) ?? 0;
    }
  }
  if (patch.events)
    state.events = merge(
      state.events,
      patch.events,
      state.removedEvents,
      importing,
    ).rows;
  const changedMinutes =
    patch.minutes && (!importing || (!state.minutes && !state.timer));
  if (patch.minutes && changedMinutes) state.minutes = patch.minutes;
  if (patch.lesson && !importing) state.lesson = patch.lesson;
  const attached = state.timer?.taskId;
  const stop =
    attached && !state.tasks.some((t) => t.id === attached && !t.completed);
  const { reports, segments } =
    patch.command || stop || changedMinutes
      ? updateTimer(state, now, patch.command, previous)
      : { reports: [], segments: [] };
  actions.push(...reports);
  return {
    row: { revision: row.revision + 1, lastWrite: write, state },
    actions,
    segments,
  };
}
