export const portraits = {
  cat: "Кот",
  fox: "Лиса",
  koala: "Коала",
  panda: "Панда",
} as const;
export const goals = {
  study: "Учёба",
  work: "Работа",
  daily: "Повседневная жизнь",
} as const;
export interface Profile {
  id: string;
  login: string;
  display_name: string;
  avatar: keyof typeof portraits | null;
  goal: keyof typeof goals | null;
}
export async function accountRequest(
  action: string,
  values?: Record<string, string>,
): Promise<{ profile?: Profile | null }> {
  const response = await fetch(
    `/api/account/${action}`,
    values
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        }
      : { cache: "no-store" },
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
