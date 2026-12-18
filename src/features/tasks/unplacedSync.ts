import type { Task } from "./types";
import { useEffect, useRef, useState } from "react";
import type { plannerStorage } from "../../shared/plannerStorage";
import { createTaskRepository, parseTasks, TASKS_KEY } from "./taskStorage";

const checkpoint = "study-planner.unplaced.v1";
const unplaced = (t: Task) => t.planned_date === null;
const byId = (tasks: Task[]) => new Map(tasks.map((t) => [t.id, t]));
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// Only merge the tray. A local placement, edit or deletion since the last
// acknowledged snapshot wins over a stale remote copy. Preserve local ordering.
export function mergeTray(local: Task[], previous: Task[], remote: Task[]) {
  const base = byId(previous),
    current = byId(local),
    incoming = byId(remote);
  const merged: Task[] = [];
  for (const task of local) {
    if (!unplaced(task) || !same(task, base.get(task.id))) merged.push(task);
    else {
      const updated = incoming.get(task.id);
      if (updated) merged.push(updated);
    }
  }
  for (const task of remote) {
    if (!current.has(task.id) && !base.has(task.id)) merged.push(task);
  }
  return merged;
}

function readTray(raw: string) {
  const tasks = parseTasks(JSON.parse(raw));
  if (!tasks.every(unplaced))
    throw new Error("Неожиданные даты в списке задач.");
  return tasks;
}

export function useUnplacedSync(
  owner: string | undefined,
  storage: ReturnType<typeof plannerStorage>,
) {
  const [unavailable, setUnavailable] = useState(false);
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    setUnavailable(false);
    if (!owner) return;
    const repository = createTaskRepository(storage);
    const controller = new AbortController();
    const { signal } = controller;
    let running = false,
      again = false;
    const request = async (change?: { revision: number; tasks: Task[] }) => {
      const response = await fetch("/api/account/unplaced", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: owner, ...change }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      });
      if (response.status === 409 && change) return null;
      if (!response.ok) throw new Error("Список недоступен.");
      const result = await response.json();
      if (!Number.isSafeInteger(result.revision))
        throw new Error("Неизвестная версия списка.");
      return result;
    };
    async function sync() {
      const before = storage.getItem(checkpoint);
      const { revision, payload } = await request();
      if (signal.aborted) return;
      const incoming = readTray(payload);
      // Re-read local data after the request so edits made during it are included.
      const current = repository.load();
      const last = storage.getItem(checkpoint);
      // Another tab acknowledged a newer snapshot while this request was running.
      if (before !== last) {
        again = true;
        return;
      }
      // No server row means a first import, including a restored older database.
      const previous =
        revision && last && storage.getItem(TASKS_KEY) ? readTray(last) : [];
      const tray = mergeTray(current, previous, incoming).filter(unplaced);
      const remote = byId(incoming);
      if (
        tray.length !== incoming.length ||
        tray.some((t) => !same(t, remote.get(t.id)))
      ) {
        const saved = await request({ revision, tasks: tray });
        if (signal.aborted) return;
        // Someone else wrote first. Reconcile again against their new revision.
        if (!saved || storage.getItem(checkpoint) !== last) {
          again = true;
          return;
        }
      }
      // Publish only the accepted version. Keep edits made while uploading it.
      const latest = repository.load();
      const next = mergeTray(latest, current.filter(unplaced), tray);
      if (!same(latest, next)) {
        repository.save(next);
        window.dispatchEvent(
          new StorageEvent("storage", { key: storage.key(TASKS_KEY) }),
        );
      }
      const snapshot = JSON.stringify(tray);
      if (snapshot !== last && (last || tray.length))
        storage.setItem(checkpoint, snapshot);
      setUnavailable(false);
    }
    function start() {
      if (running) {
        again = true;
        return;
      }
      running = true;
      pending.current = (async () => {
        try {
          do {
            again = false;
            await sync();
          } while (again && !signal.aborted);
        } catch {
          // Local edits remain intact. Retry after reconnect, focus or the next poll.
          if (!signal.aborted) setUnavailable(true);
        } finally {
          running = false;
        }
      })();
    }
    const visible = () => {
      if (!document.hidden) start();
    };
    start();
    window.addEventListener("planner-tray-change", start);
    window.addEventListener("online", start);
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    const interval = window.setInterval(visible, 30000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("planner-tray-change", start);
      window.removeEventListener("online", start);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [owner, storage]);
  return {
    unavailable,
    flush: () => pending.current,
    retry: () => window.dispatchEvent(new window.Event("planner-tray-change")),
  };
}
