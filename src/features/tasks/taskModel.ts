import type { Task, TaskColor, TaskInput, TaskPriority } from "./types";
import { placeTask } from "../calendar/scheduling";
import { localDay, localDateTime } from "../../shared/time";
import { deadlineAt, isLocalDate, isInstant } from "./taskDates";

export const priorityColors: Record<TaskPriority, TaskColor> = {
  high: "coral",
  medium: "peach",
  low: "sage",
  none: "blue",
};
export const titleLimit = 120;
const segmenter = new Intl.Segmenter("ru", { granularity: "grapheme" });
export function titleCharacters(title: string) {
  return Array.from(segmenter.segment(title), (part) => part.segment);
}
export const priorityLabels = {
  high: "Высокий",
  medium: "Средний",
  low: "Низкий",
  none: "Без приоритета",
};

export function validateInput(
  input: TaskInput,
  originalTitle?: string,
): TaskInput {
  if (typeof input.title !== "string" || !input.title.trim())
    throw new Error("Введите название задачи.");
  if (
    input.title !== originalTitle &&
    titleCharacters(input.title).length > titleLimit
  )
    throw new Error(
      `Название задачи должно содержать не более ${titleLimit} символов.`,
    );
  if (input.note !== undefined && typeof input.note !== "string")
    throw new Error("Проверьте текст заметки.");
  if (typeof input.category !== "string")
    throw new Error("Некорректная категория.");
  if (input.planned_date !== null && !isLocalDate(input.planned_date))
    throw new Error("Укажите дату дела.");
  if (
    input.estimated_minutes !== null &&
    (!Number.isSafeInteger(input.estimated_minutes) ||
      input.estimated_minutes <= 0)
  )
    throw new Error(
      "Длительность должна быть больше нуля и задана в целых минутах.",
    );
  if (!["high", "medium", "low", "none"].includes(input.priority))
    throw new Error("Выберите приоритет.");
  const deadline = input.deadline;
  if (
    deadline !== null &&
    (!deadline ||
      (deadline.kind === "date"
        ? !isLocalDate(deadline.date)
        : deadline.kind !== "datetime" || !isInstant(deadline.at)))
  )
    throw new Error("Укажите корректный срок выполнения.");
  return {
    title: input.title === originalTitle ? originalTitle : input.title.trim(),
    note: input.note?.trim() || undefined,
    category: input.category.trim(),
    planned_date: input.planned_date,
    estimated_minutes: input.estimated_minutes,
    priority: input.priority,
    deadline,
  };
}
export function createTask(input: TaskInput, id = crypto.randomUUID()): Task {
  return {
    ...validateInput(input),
    id,
    actual_minutes: 0,
    completed: false,
    schedule_blocks: [],
  };
}
export function editTask(tasks: Task[], id: string, input: TaskInput): Task[] {
  const previous = tasks.find((task) => task.id === id);
  if (!previous) throw new Error("Задача уже удалена. Обновите список.");
  const clean = validateInput(input, previous.title);
  const next = tasks.map((task) =>
    task.id === id ? { ...task, ...clean } : task,
  );
  const task = next.find((task) => task.id === id)!;
  if (
    task.planned_date &&
    task.deadline &&
    (previous.planned_date !== task.planned_date ||
      JSON.stringify(previous.deadline) !== JSON.stringify(task.deadline)) &&
    task.planned_date >
      (task.deadline.kind === "date"
        ? task.deadline.date
        : localDay(new Date(task.deadline.at)))
  ) {
    throw new Error("Нельзя разместить задачу после срока выполнения");
  }
  if (
    !task.planned_date &&
    previous.planned_date &&
    task.schedule_blocks.length
  ) {
    return next.map((item) =>
      item.id === id ? { ...item, schedule_blocks: [] } : item,
    );
  }
  if (
    task.schedule_blocks.length &&
    task.planned_date &&
    (previous.planned_date !== task.planned_date ||
      previous.estimated_minutes !== task.estimated_minutes)
  ) {
    return placeTask(
      next,
      id,
      task.planned_date,
      localDateTime(new Date(task.schedule_blocks[0].starts_at)).slice(11, 16),
      [],
    );
  }
  return next;
}
export function toggleTask(tasks: Task[], id: string): Task[] {
  const today = localDay(new Date());
  return tasks.map((task) =>
    task.id === id
      ? {
          ...task,
          completed: !task.completed,
          completed_on: task.completed ? undefined : today,
        }
      : task,
  );
}
export function deleteTask(tasks: Task[], id: string): Task[] {
  return tasks.filter((task) => task.id !== id);
}
export function isOverdue(task: Task, now: Date): boolean {
  return (
    !task.completed &&
    task.deadline !== null &&
    deadlineAt(task.deadline) < now.getTime()
  );
}
export function sortByDeadline(tasks: Task[]) {
  return [...tasks].sort((a, b) => {
    const aTime = a.deadline ? deadlineAt(a.deadline) : Infinity;
    const bTime = b.deadline ? deadlineAt(b.deadline) : Infinity;
    return aTime === bTime ? 0 : aTime < bTime ? -1 : 1;
  });
}
export function selectTasks(tasks: Task[], day: string, now: Date) {
  const sorted = sortByDeadline(tasks);
  return {
    daily: sorted.filter(
      (task) =>
        task.planned_date !== null &&
        task.planned_date <= day &&
        !task.completed &&
        !isOverdue(task, now),
    ),
    overdue: sorted.filter((task) => isOverdue(task, now)),
    completed: sorted.filter(
      (task) =>
        task.completed && (task.completed_on ?? task.planned_date) === day,
    ),
  };
}
