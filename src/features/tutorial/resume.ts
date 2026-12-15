import type { Category } from "../../shared/game";
import type { TaskPriority } from "../tasks/types";
import { localDay } from "../../shared/time";
import { point, checkpoint } from "./steps";

// Only read the two planner editors. No account or payment data belongs in a draft.
function editorDraft(form: HTMLFormElement) {
  const values = new FormData(form);
  const field = (name: string) => values.get(name)?.toString();
  const priority = form.querySelector<HTMLElement>(
    "[data-priority][aria-pressed=true]",
  )?.dataset.priority;
  return {
    title: field("title") ?? "",
    note: field("note"),
    category: field("category"),
    start: field("start"),
    end: field("end"),
    date: field("date"),
    repeat: field("weekly") ? "weekly" : field("yearly") ? "yearly" : "",
    hours: field("hours"),
    minutes: field("minutes"),
    deadlineDate: field("deadline_date"),
    deadlineTime: field("deadline_time"),
    priority: (priority ?? "none") as TaskPriority,
    assisted: !!form.querySelector(point("assisted") + ":checked"),
    keep: !!form.querySelector(point("keep") + " input:checked"),
  };
}

export function capturePage(step: string) {
  const form = document.querySelector<HTMLFormElement>(
    '[data-guide="task-form"] form, [data-guide="event-form"] form, [data-guide="edit-form"] form',
  );
  const day = document.querySelector<HTMLElement>(point("period"))?.dataset
    .calendar;
  const category = document
    .querySelector<HTMLElement>('[data-guide^="category-"][aria-pressed=true]')
    ?.dataset.guide?.slice(9) as Category | undefined;
  return { step, day, category, draft: form ? editorDraft(form) : undefined };
}
export type Page = ReturnType<typeof capturePage>;

// Never replay an action. Reopen editors with their values, revalidate old
// suggestions through the normal Save action and leave real purchases unconfirmed.
export function recover(key: string, page?: Page) {
  const safe = { initial: checkpoint(key), page: undefined };
  if (!page || page.step !== key) return safe;
  if (key.startsWith("day-") && (!page.day || page.day < localDay(new Date())))
    return safe;
  if (
    key.startsWith("day-") &&
    !page.draft &&
    !["day-title", "day-start", "day-save"].includes(key)
  )
    return { initial: key, page };
  if (!page.draft) return { initial: safe.initial, page };
  const initial = ["smart-options", "smart-more", "smart-place"].includes(key)
    ? "smart-save"
    : key;
  return { initial, page };
}
