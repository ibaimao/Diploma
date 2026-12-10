export const planningAreas = {
  study: "Учёба",
  work: "Работа",
  daily: "Повседневная жизнь",
} as const;

export type PlanningArea = keyof typeof planningAreas;

export function isPlanningArea(value: unknown): value is PlanningArea {
  return typeof value === "string" && Object.hasOwn(planningAreas, value);
}
