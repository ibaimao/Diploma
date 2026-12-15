import { capturePage, type Page } from "./resume";
import type { plannerStorage } from "../../shared/plannerStorage";
import { localDay } from "../../shared/time";
import type { Task } from "../tasks/types";
import { createTask } from "../tasks/taskModel";
import { createTaskRepository, TASKS_KEY } from "../tasks/taskStorage";
import {
  EVENTS_KEY,
  loadEvents,
  saveEvents,
  type FixedEvent,
} from "../calendar/scheduling";
import { settingsKey } from "../timer/pomodoro";

type Storage = ReturnType<typeof plannerStorage>;
export const practiceKey = "study-planner.tutorial.examples";
type Lesson = "first" | "day" | "smart" | "event";
interface Examples {
  tasks: Task[];
  events: FixedEvent[];
  ids: Partial<Record<Lesson, string>>;
  week?: string;
  movable?: string;
  durations?: string;
  page?: Page;
  fromRegistration?: boolean;
}
function dateAfter(date: Date, count: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + count);
  return localDay(d);
}
function example(
  title: string,
  day: string | null,
  priority: Task["priority"],
) {
  return createTask({
    title,
    planned_date: day,
    priority,
    category: "Пример",
    deadline: null,
    estimated_minutes: null,
  });
}

// The normal planner reads the same calendar during the tour. Only practice
// records live in this overlay. Ending a tour never restores a stale snapshot.
export function practiceStorage(
  base: Storage,
  resume: boolean,
  fromRegistration: boolean,
) {
  let data: Examples = { tasks: [], events: [], ids: {}, fromRegistration };
  if (resume) {
    const saved = base.getItem(practiceKey);
    if (saved) data = JSON.parse(saved);
  }
  function persist(next: Examples) {
    base.setItem(practiceKey, JSON.stringify(next));
    data = next;
  }
  function changed() {
    window.dispatchEvent(
      new StorageEvent("storage", { key: base.key(TASKS_KEY) }),
    );
  }
  const real = createTaskRepository(base);
  const scope = {
    keep: false,
    get fromRegistration() {
      return data.fromRegistration;
    },
    get page() {
      return data.page;
    },
    remember(step: string) {
      try {
        persist({ ...data, page: capturePage(step) });
      } catch {
        /* The account still has a safe checkpoint without the draft. */
      }
    },
    revision: 0,
    get movable() {
      return data.movable;
    },
    lesson: "first" as Lesson,
    enter(step: string) {
      const section = step.split("-")[0];
      scope.lesson =
        section === "day" || section === "smart" || section === "event"
          ? section
          : "first";
    },
    get ids() {
      return data.ids;
    },
    isExample(id: string) {
      return data.tasks.some((t) => t.id === id);
    },
    prepareCalendar() {
      const now = new Date();
      const monday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - ((now.getDay() + 6) % 7),
        12,
      );
      if (data.week === localDay(monday)) return;
      const tasks = [...data.tasks];
      for (const offset of [0, 7]) {
        for (const [name, n, priority] of [
          ["Разобрать конспект", 0, "medium"],
          ["Купить продукты", 2, "low"],
          ["Подготовить доклад", 4, "high"],
          ["Прогулка в парке", 6, "low"],
        ] as const) {
          tasks.push(example(name, dateAfter(monday, n + offset), priority));
        }
      }
      const timer = example("Почитать книгу", localDay(now), "medium");
      const movable = example("Полить цветы", null, "low");
      tasks.push(timer, movable);
      persist({ ...data, tasks, week: localDay(monday), movable: movable.id });
      changed();
    },
    prepareTimer() {
      const today = localDay(new Date());
      if (data.tasks.some((t) => t.planned_date === today && !t.completed))
        return;
      const task = example("Почитать книгу", today, "medium");
      persist({ ...data, tasks: [...data.tasks, task] });
      changed();
    },
    key: (key: string) =>
      base.key(key.includes("pomodoro.") ? "practice." + key : key),
    getItem(key: string) {
      if (key === TASKS_KEY)
        return JSON.stringify({
          version: 2,
          tasks: [...real.load(), ...data.tasks],
        });
      if (key === EVENTS_KEY)
        return JSON.stringify({
          version: 1,
          events: [...loadEvents(base), ...data.events],
        });
      if (key === settingsKey && data.durations) return data.durations;
      return base.getItem(key);
    },
    setItem(key: string, value: string) {
      if (key === settingsKey) return persist({ ...data, durations: value });
      if (key !== TASKS_KEY && key !== EVENTS_KEY)
        return base.setItem(key, value);
      const tasks = key === TASKS_KEY;
      const field = tasks ? "tasks" : "events";
      const before = tasks ? real.load() : loadEvents(base);
      const known = new Set(before.map((record) => record.id));
      const temporary = new Set(data[field].map((record) => record.id));
      const records: (Task | FixedEvent)[] = JSON.parse(value)[field];
      const added = records.find(
        (item) => !known.has(item.id) && !temporary.has(item.id),
      );
      if (added && !scope.keep) temporary.add(added.id);
      const permanent = records.filter((item) => !temporary.has(item.id));
      if (JSON.stringify(permanent) !== JSON.stringify(before)) {
        if (tasks) real.save(permanent as Task[]);
        else saveEvents(base, permanent as FixedEvent[]);
      }
      const examples = records.filter((item) => temporary.has(item.id));
      const next = {
        ...data,
        page: undefined,
        [field]: examples,
        ids: added ? { ...data.ids, [scope.lesson]: added.id } : data.ids,
      };
      if (added && scope.keep) {
        // A successful real write must never be resubmitted due to a failed checkpoint.
        data = next;
        try {
          persist(next);
        } catch {
          /* Already saved in the permanent plan. */
        }
      } else persist(next);
      scope.revision++;
    },
  };
  return scope;
}
export type Practice = ReturnType<typeof practiceStorage>;
