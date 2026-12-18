import { AccountError } from "./account-http.ts";

// A missing list means a read. Never accept a planned record or a client
// supplied owner in place of the authenticated session.
export function unplacedRequest(body: Record<string, unknown>, owner: string) {
  if (body.id !== owner)
    throw new AccountError(403, "Аккаунт изменился. Обновите страницу.");
  if (!("tasks" in body)) return null;
  const { tasks, revision } = body;
  const ids = new Set<string>();
  if (
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !Array.isArray(tasks)
  )
    throw new AccountError(400, "Проверьте список неразмещённых задач.");
  for (const task of tasks) {
    if (
      !task ||
      typeof task.id !== "string" ||
      !task.id ||
      ids.has(task.id) ||
      typeof task.title !== "string" ||
      !task.title.trim() ||
      task.planned_date !== null ||
      task.planned_start !== undefined ||
      !Array.isArray(task.schedule_blocks) ||
      task.schedule_blocks.length ||
      typeof task.completed !== "boolean" ||
      typeof task.actual_minutes !== "number" ||
      task.actual_minutes < 0 ||
      typeof task.category !== "string" ||
      !["none", "low", "medium", "high"].includes(task.priority)
    )
      throw new AccountError(400, "Проверьте данные неразмещённой задачи.");
    ids.add(task.id);
  }
  return { revision, payload: JSON.stringify(tasks) };
}

export const emptyPlan = { revision: 0, payload: "[]" };
export const stalePlan = () =>
  new AccountError(409, "Список изменился. Обновите данные.");
