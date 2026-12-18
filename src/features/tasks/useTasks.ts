import { usePlannerStorage } from "../../shared/plannerStorage";
import { useCallback, useEffect, useState } from "react";
import { assertTaskTime, loadEvents } from "../calendar/scheduling";
import type { Task } from "./types";
import { createTaskRepository, TASKS_KEY } from "./taskStorage";

// Save first: an unavailable/full storage must never look like a successful change.
export function useTasks(onCreated?: (id: string) => void) {
  const storage = usePlannerStorage();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const reload = useCallback(() => {
    try {
      setTasks(createTaskRepository(storage).load());
      setReady(true);
      setError("");
    } catch {
      setReady(false);
      setError(
        "Не удалось прочитать задачи. Сохранённые данные не изменены. Проверьте доступ к хранилищу и повторите попытку.",
      );
    }
  }, [storage]);
  useEffect(() => {
    reload();
    const sync = (event: StorageEvent) => {
      if (event.key === storage.key(TASKS_KEY) || event.key === null) reload();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [reload, storage]);
  function changeOrThrow(update: (current: Task[]) => Task[]): true {
    const repository = createTaskRepository(storage);
    const current = repository.load();
    const knownIds = new Set(current.map((task) => task.id));
    const next = update(current);
    const events = loadEvents(storage);
    for (const task of next) {
      if (task.completed) continue;
      assertTaskTime(task, next, events);
    }
    repository.save(next);
    const tray = (items: Task[]) =>
      JSON.stringify(items.filter((t) => t.planned_date === null));
    if (tray(current) !== tray(next))
      window.dispatchEvent(new window.Event("planner-tray-change"));
    for (const task of next) if (!knownIds.has(task.id)) onCreated?.(task.id);
    setTasks(next);
    setError("");
    return true;
  }
  function change(update: (current: Task[]) => Task[]): boolean {
    try {
      return changeOrThrow(update);
    } catch (cause) {
      setError(
        `Изменения не сохранены. ${cause instanceof Error ? cause.message : "Проверьте доступ к хранилищу."}`,
      );
      return false;
    }
  }
  return { tasks, error, ready, change, changeOrThrow, reload };
}
