import type { PlanningArea } from "../../shared/planningAreas";

export const portraits = {
  cat: "Кот",
  fox: "Лиса",
  koala: "Коала",
  panda: "Панда",
} as const;
export interface Profile {
  id: string;
  login: string;
  display_name: string;
  avatar: keyof typeof portraits | null;
  planning_areas: PlanningArea[];
  tutorial?: string;
  profile_version?: number;
}
export async function accountRequest(
  action: string,
  values?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ profile?: Profile | null; sync?: boolean }> {
  const response = await fetch(
    `/api/account/${action}`,
    values
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
          signal,
        }
      : { cache: "no-store", signal },
  );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error(
      "Сервис аккаунтов недоступен. Проверьте подключение к серверу.",
    );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Запрос не выполнен.");
  return result;
}
export function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Не удалось выполнить запрос.";
}
