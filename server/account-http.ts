import { isPlanningArea } from "../src/shared/planningAreas.ts";

export const limited = "Слишком много попыток входа. Повторите через 15 минут.";
export const invalidLogin = "Неверный логин или пароль.";
type Field = (key: string) => string;

export class AccountError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function cookie(request: Request, name: string) {
  return request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((value) => value.startsWith(name + "="))
    ?.slice(name.length + 1);
}

export function validateRequest(request: Request, action: string) {
  if (
    ![
      "session",
      "game",
      "tutorial",
      "unplaced",
      "profile",
      "register",
      "login",
      "logout",
    ].includes(action)
  )
    throw new AccountError(404, "Действие не найдено.");
  if (request.method !== (action === "session" ? "GET" : "POST"))
    throw new AccountError(405, "Метод недоступен.");
  if (
    request.method === "POST" &&
    (request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json"))
  )
    throw new AccountError(403, "Недопустимый запрос.");
}

export const requestLimit = (action: string) =>
  action === "unplaced" ? 1024 * 1024 : 4096;

export async function accountFields(request: Request, action: string) {
  const raw = request.method === "POST" ? await request.text() : "{}";
  if (new TextEncoder().encode(raw).byteLength > requestLimit(action))
    throw new AccountError(413, "Слишком большой запрос.");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AccountError(400, "Некорректный запрос.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new AccountError(400, "Некорректный запрос.");
  const values = data as Record<string, unknown>;
  const field: Field = (key) => {
    const value = values[key];
    return typeof value === "string" ? value : "";
  };
  return { field, values };
}

export function loginFields(field: Field) {
  const handle = field("login").trim();
  if (!/^[A-Za-zА-Яа-яЁё0-9_.-]{3,32}$/u.test(handle))
    throw new AccountError(
      400,
      "Логин должен содержать от 3 до 32 букв, цифр или знаков . _ -",
    );
  return { handle, password: field("password") };
}

export function validateRegistration(password: string, repeat: string) {
  if (password.length < 8)
    throw new AccountError(400, "Введите не менее 8 символов пароля.");
  if (password !== repeat)
    throw new AccountError(400, "Пароли должны совпадать.");
}

export function tutorialStep(field: Field, owner: string) {
  if (field("id") !== owner)
    throw new AccountError(409, "Аккаунт изменился. Обновите страницу.");
  const step = field("step");
  if (!/^[a-z][a-z0-9-]{0,47}$/.test(step))
    throw new AccountError(400, "Проверьте этап обучения.");
  return step;
}

export function profileFields(
  { field, values }: Awaited<ReturnType<typeof accountFields>>,
  owner: string,
) {
  const name = field("name").trim();
  const avatar = field("avatar");
  if (
    !name ||
    Array.from(name).length > 64 ||
    !["cat", "fox", "koala", "panda"].includes(avatar)
  )
    throw new AccountError(400, "Проверьте имя и аватар.");
  const areas = values.planning_areas;
  if (
    !Array.isArray(areas) ||
    areas.length > 3 ||
    !areas.every(isPlanningArea) ||
    new Set(areas).size !== areas.length
  )
    throw new AccountError(400, "Проверьте выбранные сферы планирования.");
  if (field("id") !== owner)
    throw new AccountError(409, "Аккаунт изменился. Обновите страницу.");
  return { display_name: name, avatar, planning_areas: areas };
}

export async function accountResponse(
  handle: (headers: Headers) => Promise<object>,
) {
  const headers = new Headers({
    "Cache-Control": "no-store, private",
    Vary: "Cookie",
  });
  try {
    return Response.json(await handle(headers), { headers });
  } catch (error) {
    const known = error instanceof AccountError;
    return Response.json(
      {
        error: known
          ? error.message
          : "Не удалось связаться с сервисом аккаунтов.",
      },
      { status: known ? error.status : 503, headers },
    );
  }
}
