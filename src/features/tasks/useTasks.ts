import { usePlannerStorage } from "../../shared/plannerStorage";
import { useCallback, useEffect, useState } from "react";
import { assertFree, loadEvents, taskIntervals } from "../calendar/scheduling";
import { deadlineAt } from "./taskDates";
import type { Task } from "./types";
import { createTaskRepository, TASKS_KEY } from "./taskStorage";

// Save first: an unavailable/full storage must never look like a successful change.
export function useTasks() {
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
    const next = update(repository.load());
    const events = loadEvents(storage);
    for (const task of next)
      for (const { start, end } of taskIntervals(task)) {
        if (
          task.deadline &&
          (task.planned_start ? start : end) >
            deadlineAt(task.deadline) + (task.deadline.kind === "date" ? 1 : 0)
        )
          throw new Error(
            "Нельзя разместить задачу после срока выполнения: задача закончится позже установленного срока.",
          );
        assertFree(start, end, next, events, task.id);
      }
    repository.save(next);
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
