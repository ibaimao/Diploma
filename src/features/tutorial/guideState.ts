import type { Section } from "../../app/Navigation";
import type { GameView, Item } from "../../shared/game";
import type { Task } from "../tasks/types";
import type { usePomodoro } from "../timer/usePomodoro";
import type { Run } from "./context";
import { point, steps, stepIndex } from "./steps";
import { localDay } from "../../shared/time";

export interface Live {
  run: Run;
  section: Section;
  tasks: Task[];
  timer: ReturnType<typeof usePomodoro>;
  view?: GameView;
  preview: Item | null;
  reveal: (task: { id: string; day: string }) => void;
}
export interface Memory {
  editRevision: number;
  purchase?: string;
}
export const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);
const shown = (key: string) => find(point(key));
const field = (key: string) =>
  document.querySelector<HTMLInputElement>('dialog[open] [name="' + key + '"]');
const pressed = (key: string) =>
  shown(key)?.getAttribute("aria-pressed") === "true";
const byTask = (id?: string) => '[data-task-id="' + CSS.escape(id ?? "") + '"]';
// Only the saved occurrence in the selected local day is a valid result.
// FullCalendar inserts the event after the planner has committed the task.
function resultSelector(task: Task) {
  return (
    '.fc-dayGridWeek-view td.fc-daygrid-day[data-date="' +
    task.planned_date +
    '"] .fc-event' +
    byTask(task.id)
  );
}

export function visibleTarget(node: HTMLElement | null) {
  if (
    !node ||
    node.closest("[inert],[hidden]") ||
    !node.getClientRects().length
  )
    return false;
  const box = node.getBoundingClientRect();
  if (
    !box.width ||
    !box.height ||
    getComputedStyle(node).visibility !== "visible"
  )
    return false;
  const frame = node.closest(
    ".fc-scrollgrid-section-body .fc-scroller-harness",
  );
  return !frame || frame.clientHeight > 0;
}

const roles = { hats: "hat", neck: "neck", clothes: "clothes", bowls: "room" };
export function following(step: string) {
  return steps[stepIndex(step) + 1]?.id ?? "finish";
}

// Read semantic state after React has committed. A save or purchase is never
// inferred from a click, a dismissed dialog or the label of a button.
export function transition(
  { run, section, tasks, timer, view, preview }: Live,
  memory: Memory,
) {
  const { step, practice } = run;
  const { ids } = practice;
  const first = tasks.find((t) => t.id === ids.first);
  const added = tasks.find((t) => t.id === ids.day);
  const placed = tasks.find((t) => t.id === ids.smart);
  const form = shown("task-form");
  const day = shown("day");
  const options = shown("options");
  const next = following(step);
  if (
    step.startsWith("first-") &&
    stepIndex(step) >= stepIndex("first-open") &&
    !first
  )
    return "first-add";
  if (
    step.startsWith("first-") &&
    stepIndex(step) < stepIndex("first-open") &&
    first &&
    !form
  )
    return "first-open";
  if (
    step.startsWith("first-") &&
    stepIndex(step) > stepIndex("first-add") &&
    stepIndex(step) < stepIndex("first-open") &&
    !form
  )
    return "first-add";
  if (step.startsWith("day-") && step !== "day-open" && !day && !form)
    return added ? "event-about" : "day-open";
  if (
    step.startsWith("day-") &&
    stepIndex(step) >= stepIndex("day-title") &&
    stepIndex(step) <= stepIndex("day-save") &&
    !form
  )
    return added && added.planned_date === day?.dataset.day
      ? "day-move"
      : "day-add";
  if (
    step.startsWith("event-") &&
    stepIndex(step) >= stepIndex("event-title") &&
    !shown("event-form")
  )
    return ids.event ? "smart-about" : "event-add";
  if (
    step.startsWith("smart-") &&
    stepIndex(step) >= stepIndex("smart-title") &&
    step !== "smart-result"
  ) {
    if (
      placed?.planned_date &&
      placed.schedule_blocks.length &&
      !form &&
      !options
    ) {
      if (visibleTarget(find(resultSelector(placed)))) return "smart-result";
      return step === "smart-place" ? null : "smart-place";
    }
    if (!form) return "smart-add";
    if (stepIndex(step) >= stepIndex("smart-options") && !options)
      return "smart-save";
    if (options && stepIndex(step) < stepIndex("smart-options"))
      return "smart-options";
    if (
      !options &&
      stepIndex(step) >= stepIndex("smart-length") &&
      !shown("length")
    )
      return "smart-duration";
    if (step === "smart-save" && !find('[data-guide="assisted"]:checked'))
      return "smart-method";
  }
  switch (step) {
    case "first-add":
    case "day-add":
    case "smart-add":
      return form ? next : null;
    case "first-open":
      if (shown("details")?.dataset.taskId === ids.first) return next;
      break;
    case "first-edit":
      if (shown("edit-form")) {
        memory.editRevision = practice.revision;
        return next;
      }
      if (!shown("details")) return "first-open";
      break;
    case "first-update":
      if (!shown("edit-form"))
        return practice.revision > memory.editRevision ? next : "first-open";
      break;
    case "first-list":
      return section === "tasks" ? next : null;
    case "first-check":
      return first?.completed ? next : null;
    case "calendar":
      return section === "calendar" ? next : null;
    case "week-next":
      return find(".go-today") ? next : null;
    case "drag":
      if (
        !day &&
        !tasks.some((t) => t.id === practice.movable && t.planned_date === null)
      )
        return "day-open";
      if (
        day &&
        tasks.some(
          (t) =>
            t.id === practice.movable && t.planned_date === day.dataset.day,
        )
      )
        return "day-see";
      break;
    case "day-open":
      return day ? next : null;
    case "event-add":
      return shown("event-form") ? next : null;
    case "smart-duration":
      return shown("length") ? next : null;
    case "smart-method":
      return find('[data-guide="assisted"]:checked') ? next : null;
    case "timer":
      return section === "timer" ? next : null;
    case "timer-pick":
      return shown("picker") ? next : null;
    case "timer-choice":
      if (!shown("picker")) return timer.taskId ? next : "timer-pick";
      break;
    case "timer-start":
    case "timer-resume":
      return timer.session.endsAt !== null ? next : null;
    case "timer-pause":
      return timer.session.started && timer.session.endsAt === null
        ? next
        : null;
    case "timer-reset":
      return !timer.session.started ? next : null;
    case "timer-settings":
      return shown("durations") ? next : null;
    case "timer-minutes":
    case "timer-close":
      return !shown("durations") ? "pet" : null;
    case "rewards":
      return section === "rewards" ? next : null;
    case "shop":
      return section === "shop" ? next : null;
    case "hats":
    case "neck":
    case "clothes":
    case "bowls":
      return pressed("category-" + roles[step]) ? next : null;
    case "try":
      return preview && preview.price > 0 ? next : null;
    case "cancel":
      return !preview ? next : null;
    case "buy":
      if (shown("confirmation")) {
        memory.purchase = shown("confirmation")!.dataset.item;
        return next;
      }
      break;
    case "confirm":
      if (!shown("confirmation")) {
        if (memory.purchase && view?.inventory.includes(memory.purchase))
          return "owned";
        memory.purchase = undefined;
        return "buy";
      }
      break;
  }
  return null;
}

export function hint(live: Live, memory: Memory, index: number) {
  const step = steps[index];
  const { id } = step;
  const { practice } = live.run;
  const { ids } = practice;
  let { target, text, action, optional } = step;
  let valid = true;
  const error = find("dialog[open]:not([data-choosing=true]) [role=alert]");
  if (id.endsWith("-title")) valid = !!field("title")?.value.trim();
  if (id === "smart-length") {
    const hours = field("hours"),
      minutes = field("minutes");
    valid = !!(
      hours?.validity.valid &&
      minutes?.validity.valid &&
      +hours.value * 60 + +minutes.value > 0
    );
  }
  if (id === "first-open") target = ".unplaced-task" + byTask(ids.first);
  if (id === "first-check" || id === "first-done")
    target = byTask(ids.first) + " " + target;
  if (id === "day-move") target = byTask(ids.day) + " " + target;
  if (id === "drag") target = ".unplaced-task" + byTask(practice.movable);
  if (id === "day-open") {
    const today = localDay(new Date());
    const date = Array.from(
      document.querySelectorAll<HTMLElement>("th[data-date]"),
    ).find((el) => el.dataset.date! >= today)?.dataset.date;
    if (date) target = 'th[data-date="' + date + '"] [data-navlink]';
  }
  const placed = live.tasks.find((t) => t.id === ids.smart);
  const showingResult =
    (id === "smart-place" || id === "smart-result") &&
    placed?.planned_date &&
    placed.schedule_blocks.length &&
    !shown("task-form") &&
    !shown("options");
  if (showingResult && placed) target = resultSelector(placed);
  if (id === "smart-more" && shown("more")?.matches(":disabled"))
    text =
      "Сейчас показаны все варианты. Если вариантов больше, эта кнопка предложит другие.";
  if (id === "first-done" && !find(target)) target = point("nav-tasks");

  if (id === "try") {
    const other = Array.from(
      document.querySelectorAll<HTMLElement>('[data-base="false"]'),
    ).find((el) => !el.querySelector(".product-action.selected"));
    if (other)
      target =
        '[data-product="' +
        CSS.escape(other.dataset.product!) +
        '"] ' +
        point("try");
  }
  if (id === "buy") {
    if (practice.fromRegistration)
      text =
        "За регистрацию ты получил 20 монет. Хочешь купить первый аксессуар? Нажми на его цену. Можно сохранить монеты на потом.";
    const prices = Array.from(
      document.querySelectorAll<HTMLElement>(point("price")),
    );
    const affordable = prices.find((p) => {
      const item = live.view?.items.find(
        (i) =>
          i.id === p.closest<HTMLElement>("[data-product]")?.dataset.product,
      );
      return item && item.price <= live.view!.balance;
    });
    if (affordable)
      target =
        '[data-product="' +
        CSS.escape(
          affordable.closest<HTMLElement>("[data-product]")!.dataset.product!,
        ) +
        '"] ' +
        point("price");
    if (!prices.length) target = point("products");
    if (!affordable)
      text =
        "Можно выбрать другую категорию или сохранить монеты и пропустить покупку.";
    if (find(".game-error"))
      text = "Покупка не прошла. Проверь баланс или выбери другую вещь.";
  }
  if (id === "owned" && memory.purchase)
    target =
      '[data-product="' + CSS.escape(memory.purchase) + '"] ' + point("equip");
  if (id === "owned" && !find(target)) target = point("products");
  if (showingResult && !visibleTarget(find(target))) {
    text = "Задача сохранена. Открываем её неделю в календаре.";
    action = true;
  }
  if (id === "smart-place" && shown("place") && error)
    text =
      "Разместить задачу не удалось. Проверь сообщение и повтори попытку или выбери другой вариант.";
  if (id === "confirm")
    valid = !find(
      '[data-guide="confirmation"] .editor-actions button:disabled',
    );
  if ((id.endsWith("-save") || id === "first-update") && error) {
    target = "dialog[open]:not([data-choosing=true]) [role=alert]";
    text =
      id === "smart-save" && error.textContent?.includes("свободное время")
        ? "Задача не помещается в доступные часы. Уменьши длительность или отодвинь срок и снова нажми «Сохранить»."
        : "Проверь выделенное сообщение, исправь данные и сохрани ещё раз.";
  }
  if (id.startsWith("smart-") && shown("options") && !shown("place")) {
    target = ".options-close";
    action = true;
    text =
      "Свободное время изменилось. Закрой варианты и запусти подбор ещё раз.";
  }
  if (live.run.error) text = live.run.error;
  return {
    id,
    target,
    text,
    action,
    optional,
    valid,
    pending:
      showingResult && placed?.planned_date && !visibleTarget(find(target))
        ? { id: placed.id, day: placed.planned_date }
        : undefined,
  };
}
