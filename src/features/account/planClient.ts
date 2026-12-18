import { createContext } from "react";
import type {
  Plan,
  PlanChange,
  Snapshot,
  TimerCommand,
} from "../../shared/plan";
import { TASKS_KEY } from "../tasks/taskStorage";
import {
  EVENTS_KEY,
  assertTaskTime,
  assertEventFree,
} from "../calendar/scheduling";
import { settingsKey } from "../timer/pomodoro";
import { practiceKey } from "../tutorial/practice";
import { localDay } from "../../shared/time";
import { message } from "./api";

export const lessonKey = "study-planner.tutorial.step";
export const gameUpdate = "planner-reward-update";
type Pending = { write: string; patch: PlanChange };
class Conflict extends Error {
  constructor() {
    super(
      "Эти данные изменены на другом устройстве. Ваш вариант не записан поверх новой версии.",
    );
  }
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const keys = Object.keys(a) as (keyof typeof a)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
  );
}

// A new entry or unrelated edit can be rebased. For the same ID require the
// exact base version. A missing row on the server may mean a deletion.
export function rebaseRows<T extends { id: string }>(
  base: T[],
  edited: T[],
  remote: T[],
) {
  const old = new Map(base.map((row) => [row.id, row]));
  const next = new Map(edited.map((row) => [row.id, row]));
  const merged = new Map(remote.map((row) => [row.id, row]));
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const before = old.get(id),
      after = next.get(id),
      now = merged.get(id);
    if (same(before, after) || same(after, now)) continue;
    if (!same(before, now)) throw new Conflict();
    if (after) merged.set(id, after);
    else merged.delete(id);
  }
  return [...merged.values()];
}
function rebase(patch: PlanChange, base: Plan, remote: Plan) {
  if (patch.importing) return patch;
  const next = { ...patch };
  if (patch.tasks)
    next.tasks = rebaseRows(base.tasks, patch.tasks, remote.tasks);
  if (patch.events)
    next.events = rebaseRows(base.events, patch.events, remote.events);
  if (patch.tasks || patch.events) {
    const tasks = next.tasks ?? remote.tasks,
      events = next.events ?? remote.events;
    try {
      for (const task of tasks)
        if (!task.completed) assertTaskTime(task, tasks, events);
      for (const event of events)
        assertEventFree(
          event,
          tasks,
          events.filter((e) => e.id !== event.id),
          event.title,
        );
    } catch {
      throw new Conflict();
    }
  }
  for (const field of ["minutes", "lesson"] as const) {
    if (
      patch[field] &&
      !same(base[field], remote[field]) &&
      !same(patch[field], remote[field])
    )
      throw new Conflict();
  }
  if (
    patch.command &&
    patch.command.kind !== "tick" &&
    !same(base.timer, remote.timer)
  ) {
    const old = base.timer,
      fresh = remote.timer;
    // Another tab may just have recorded the next heartbeat of this run.
    if (
      !old ||
      !fresh ||
      old.run !== fresh.run ||
      old.taskId !== fresh.taskId ||
      old.reviewing !== fresh.reviewing ||
      old.session.endsAt !== fresh.session.endsAt
    )
      throw new Conflict();
  }
  return next;
}

export function planClient(id: string) {
  const prefix = "account." + id + ".";
  const journal = prefix + "plan.pending";
  const examples = prefix + practiceKey;
  const listeners = new Set<() => void>();
  let snapshot: Snapshot | undefined;
  let pending: Pending[] = [];
  let active = false,
    busy: Promise<void> | undefined;
  let status = {
    ready: false,
    error: "",
    conflict: false,
    lessonVersion: 0,
    saving: false,
  };
  let optimistic: Plan;
  let offset = 0;
  let generation = 0;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  function notify(change: Partial<typeof status> = {}) {
    status = { ...status, ...change, saving: pending.length > 0 };
    for (const f of listeners) f();
  }
  async function send(data: Record<string, unknown> = {}): Promise<Snapshot> {
    const body = JSON.stringify({ ...data, id, zone });
    const result = await fetch("/api/account/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: body.length < 15000,
      signal: AbortSignal.timeout(15000),
    });
    if (result.status === 409) throw new Conflict();
    if (!result.headers.get("content-type")?.includes("application/json"))
      throw new Error("Сервис синхронизации недоступен.");
    const dataOut = await result.json();
    if (!result.ok)
      throw new Error(dataOut.error || "Не удалось сохранить план.");
    offset = dataOut.serverTime - Date.now();
    // Fixed events and date-only entries are local civil time. Timed blocks
    // are instants and can cross midnight when travelling.
    for (const item of dataOut.plan.tasks) {
      if (item.schedule_blocks.length)
        item.planned_date = localDay(
          new Date(item.schedule_blocks[0].starts_at),
        );
    }
    return dataOut;
  }
  function persist() {
    if (pending.length)
      sessionStorage.setItem(journal, JSON.stringify({ snapshot, pending }));
    else sessionStorage.removeItem(journal);
  }
  function install(saved: Snapshot, external: boolean) {
    const previous = optimistic;
    snapshot = saved;
    optimistic = { ...saved.plan };
    for (const { patch } of pending)
      if (!patch.importing) {
        if (patch.tasks) optimistic.tasks = patch.tasks;
        if (patch.events) optimistic.events = patch.events;
        if (patch.minutes) optimistic.minutes = patch.minutes;
        if (patch.lesson) optimistic.lesson = patch.lesson;
      }
    const lessonChanged =
      external && !same(previous?.lesson, optimistic.lesson);
    if (lessonChanged) {
      if (optimistic.lesson.examples)
        sessionStorage.setItem(examples, optimistic.lesson.examples);
      else sessionStorage.removeItem(examples);
    }
    persist();
    notify({
      ready: true,
      error: "",
      conflict: false,
      lessonVersion: status.lessonVersion + Number(lessonChanged),
    });
    if (previous) {
      for (const [field, key] of [
        ["tasks", TASKS_KEY],
        ["events", EVENTS_KEY],
      ] as const)
        if (!same(previous[field], optimistic[field]))
          window.dispatchEvent(
            new StorageEvent("storage", { key: prefix + key }),
          );
    }
  }

  async function drain(token: number, refresh: boolean) {
    const alive = () => active && token === generation;
    let collisions = 0;
    if (refresh && !pending.length) {
      const remote = await send();
      if (!alive()) return;
      // Do not change the base underneath an open editor or an action sent
      // while the read was in flight. Its next save must pass the version test.
      if (
        !pending.length &&
        (!status.ready ||
          !document.querySelector(
            "dialog[open] form,.pom-form,.profile-overlay",
          ))
      ) {
        if (!snapshot || remote.revision !== snapshot.revision || !status.ready)
          install(remote, true);
        else if (status.error) notify({ error: "" });
      }
    }
    while (pending.length && alive()) {
      const op = pending[0];
      let saved: Snapshot;
      try {
        saved = await send({ ...op, revision: snapshot!.revision });
      } catch (error) {
        if (!(error instanceof Conflict) || ++collisions > 4) throw error;
        const remote = await send();
        if (!alive()) return;
        if (remote.lastWrite === op.write) {
          pending.shift();
          install(remote, true);
          continue;
        }
        if (op.patch.command?.kind === "tick") pending.shift();
        // Rebase all queued edits, not just the first one.
        let base = snapshot!.plan,
          updated = remote.plan;
        const rebased = pending.map((item) => {
          const patch = rebase(item.patch, base, updated);
          base = { ...base, ...item.patch };
          updated = { ...updated, ...patch };
          return { ...item, patch };
        });
        pending = rebased;
        install(remote, true);
        continue;
      }
      if (!alive()) return;
      pending.shift();
      collisions = 0;
      install(saved, false);
      if (op.patch.tasks || op.patch.command)
        window.dispatchEvent(new window.Event(gameUpdate));
    }
  }
  function run(refresh = false) {
    if (!active || busy || status.conflict) return busy;
    const token = generation;
    busy = drain(token, refresh)
      .catch((e) => {
        if (active && generation === token)
          notify({
            error:
              e instanceof TypeError || e instanceof DOMException
                ? "Сервер недоступен. Проверьте соединение и повторите попытку."
                : message(e),
            conflict: e instanceof Conflict,
          });
      })
      .finally(() => {
        if (generation !== token) return;
        busy = undefined;
        if (pending.length && !status.error) void run();
      });
    return busy;
  }
  function change(patch: PlanChange) {
    if (!active || !snapshot || status.conflict) throw new Conflict();
    const op = { write: crypto.randomUUID(), patch };
    // Coalesce rapid tutorial checkpoints behind the current request.
    const last = pending.at(-1);
    const replace = patch.lesson && pending.length > 1 && last?.patch.lesson;
    if (replace) pending.pop();
    pending.push(op);
    try {
      persist();
    } catch (e) {
      pending.pop();
      if (replace) pending.push(last!);
      throw e;
    }
    if (!patch.importing) optimistic = { ...optimistic, ...patch };
    notify();
    void run();
  }
  function command(action: TimerCommand) {
    if (
      action.kind === "tick" &&
      (pending.length || status.error || !optimistic.timer?.session.endsAt)
    )
      return;
    try {
      change({ command: action });
    } catch (e) {
      notify({ error: message(e) });
    }
  }
  function refresh() {
    if (document.hidden) return;
    void run(true);
  }
  async function flush() {
    do {
      await run();
      if (status.error) throw new Error(status.error);
    } while (pending.length);
  }
  function start() {
    active = true;
    generation++;
    const token = generation;
    try {
      const cached = sessionStorage.getItem(journal);
      if (cached) {
        const data = JSON.parse(cached);
        pending = data.pending;
        snapshot = data.snapshot;
      }
      void run(true);
    } catch (e) {
      notify({ error: message(e), conflict: true });
    }
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 30000);
    return () => {
      if (token === generation) {
        active = false;
        generation++;
        busy = undefined;
      }
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
    };
  }
  function saveLesson(step: string) {
    const lesson = { step, examples: sessionStorage.getItem(examples) };
    if (!same(lesson, optimistic.lesson)) change({ lesson });
  }
  const storage = {
    key: (key: string) => prefix + key,
    getItem(key: string) {
      if (key === TASKS_KEY)
        return JSON.stringify({ version: 2, tasks: optimistic.tasks });
      if (key === EVENTS_KEY)
        return JSON.stringify({ version: 1, events: optimistic.events });
      if (key === settingsKey)
        return optimistic.minutes ? JSON.stringify(optimistic.minutes) : null;
      if (key === lessonKey) return optimistic.lesson.step;
      return sessionStorage.getItem(prefix + key);
    },
    setItem(key: string, value: string) {
      if (key === TASKS_KEY) return change({ tasks: JSON.parse(value).tasks });
      if (key === EVENTS_KEY)
        return change({ events: JSON.parse(value).events });
      if (key === settingsKey) return change({ minutes: JSON.parse(value) });
      if (key === lessonKey) return saveLesson(value);
      sessionStorage.setItem(prefix + key, value);
      if (key === practiceKey)
        queueMicrotask(() => {
          if (!active || !optimistic || status.conflict) return;
          try {
            saveLesson(optimistic.lesson.step);
          } catch (e) {
            notify({ error: message(e) });
          }
        });
    },
  };
  return {
    storage,
    start,
    flush,
    change,
    command,
    refresh,
    get plan() {
      return optimistic;
    },
    get offset() {
      return offset;
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: () => status,
    retry: () => {
      notify({ error: "", conflict: false });
      void run(true);
    },
    discard: () => {
      sessionStorage.removeItem(journal);
      location.reload();
    },
    clear: () => {
      sessionStorage.removeItem(journal);
      sessionStorage.removeItem(examples);
    },
  };
}
export type PlanClient = ReturnType<typeof planClient>;
export const AccountPlan = createContext<PlanClient | null>(null);
