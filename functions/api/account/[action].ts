import {
  createClient,
  type AuthError,
  type Session,
} from "@supabase/supabase-js";

interface Bindings {
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
}
type Context = { request: Request; env: Bindings; params: { action: string } };
const handlePattern = /^[A-Za-zА-Яа-яЁё0-9_.-]{3,32}$/u;
const limited = "Слишком много попыток входа. Повторите через 15 минут.";
const invalidLogin = "Неверный логин или пароль.";

class AccountError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
function authError(error: AuthError): never {
  if (error.message.includes("planner_login_limit"))
    throw new AccountError(429, limited);
  if (error.status === 429)
    throw new AccountError(429, "Слишком много запросов. Попробуйте позже.");
  if (error.code === "email_not_confirmed")
    throw new AccountError(403, "Сначала подтвердите почту.");
  if (error.code === "weak_password")
    throw new AccountError(400, "Выберите более надёжный пароль.");
  if (error.code === "same_password")
    throw new AccountError(400, "Новый пароль должен отличаться от старого.");
  if (error.status && error.status >= 500)
    throw new AccountError(503, "Сервис аккаунтов временно недоступен.");
  throw new AccountError(
    400,
    "Проверьте введённые данные и срок действия кода.",
  );
}
function cookie(request: Request, name: string) {
  return request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((s) => s.startsWith(name + "="))
    ?.slice(name.length + 1);
}
const accessCookie = "__Host-planner-access";
const refreshCookie = "__Host-planner-refresh";
function sessionCookies(headers: Headers, session: Session | null) {
  for (const [name, token, age] of [
    [accessCookie, session?.access_token ?? "", session?.expires_in ?? 0],
    [refreshCookie, session?.refresh_token ?? "", session ? 30 * 86400 : 0],
  ]) {
    headers.append(
      "Set-Cookie",
      `${name}=${token}; Max-Age=${age}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    );
  }
}

async function account({ request, params, env }: Context, headers: Headers) {
  const action = params.action;
  if (request.method !== (action === "session" ? "GET" : "POST"))
    throw new AccountError(405, "Метод недоступен.");
  if (
    request.method === "POST" &&
    (request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json"))
  )
    throw new AccountError(403, "Недопустимый запрос.");
  const access = cookie(request, accessCookie);
  const refresh = cookie(request, refreshCookie);
  if (action === "session" && !access && !refresh) return { profile: null };
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY)
    throw new AccountError(
      503,
      "Для аккаунтов требуется подключение Supabase.",
    );

  const ip = request.headers.get("cf-connecting-ip");
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { headers: ip ? { "Sb-Forwarded-For": ip } : {} },
  });
  const raw = request.method === "POST" ? await request.text() : "{}";
  if (raw.length > 4096) throw new AccountError(413, "Слишком большой запрос.");
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AccountError(400, "Некорректный запрос.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new AccountError(400, "Некорректный запрос.");
  const field = (key: string) =>
    typeof data[key] === "string" ? (data[key] as string) : "";
  const handle = field("login").trim();
  const email = field("email").trim();
  const password = field("password");
  const code = field("code").trim();
  if (["register", "login"].includes(action) && !handlePattern.test(handle))
    throw new AccountError(
      400,
      "Логин должен содержать от 3 до 32 букв, цифр или знаков . _ -",
    );
  if (
    ["register", "recover", "reset", "confirm", "resend"].includes(action) &&
    (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254)
  )
    throw new AccountError(400, "Проверьте адрес почты.");
  if (["register", "reset"].includes(action) && password.length < 8)
    throw new AccountError(400, "Введите не менее 8 символов пароля.");
  if (["confirm", "reset"].includes(action) && !/^\d{6}$/.test(code))
    throw new AccountError(400, "Введите шестизначный код из письма.");

  async function lookup() {
    const { data, error } = await client.rpc("account_login_email", { handle });
    if (error) throw error;
    return data as string | null;
  }
  async function renewed() {
    if (!refresh) return null;
    const { data, error } = await client.auth.refreshSession({
      refresh_token: refresh,
    });
    if (error && (!error.status || error.status >= 500)) authError(error);
    sessionCookies(headers, data.session);
    return data.session?.access_token ?? null;
  }
  switch (action) {
    case "register": {
      if (await lookup()) throw new AccountError(409, "Этот логин уже занят.");
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { data: { login: handle } },
      });
      if (error) {
        if (await lookup())
          throw new AccountError(409, "Этот логин уже занят.");
        authError(error);
      }
      if (data.session)
        throw new AccountError(
          503,
          "В Supabase требуется включить подтверждение почты.",
        );
      return {};
    }
    case "login": {
      if (!password) throw new AccountError(400, "Введите пароль.");
      if (!ip)
        throw new AccountError(503, "Не удалось проверить адрес подключения.");
      const reservation = await client.rpc("account_reserve_login", {
        handle,
        client_ip: ip,
      });
      if (reservation.error) throw reservation.error;
      if (!reservation.data) throw new AccountError(429, limited);
      const address = await lookup();
      if (!address) throw new AccountError(401, invalidLogin);
      const { data, error } = await client.auth.signInWithPassword({
        email: address,
        password,
      });
      // A fresh client keeps privileged RPCs separate from the user's GoTrue session.
      if (
        !error ||
        error.code === "email_not_confirmed" ||
        (error.status ?? 500) >= 500
      ) {
        const service = createClient(
          env.SUPABASE_URL,
          env.SUPABASE_SECRET_KEY,
          {
            auth: { persistSession: false, autoRefreshToken: false },
          },
        );
        const released = await service.rpc("account_release_login", {
          reservation: reservation.data,
        });
        if (released.error) throw released.error;
      }
      if (error) {
        if (
          error.code === "invalid_credentials" &&
          !error.message.includes("planner_login_limit")
        )
          throw new AccountError(401, invalidLogin);
        authError(error);
      }
      sessionCookies(headers, data.session);
      return {};
    }
    case "recover":
    case "resend": {
      const { error } =
        action === "recover"
          ? await client.auth.resetPasswordForEmail(email)
          : await client.auth.resend({ type: "signup", email });
      if (
        error &&
        (error.status === 429 || !error.status || error.status >= 500)
      )
        authError(error);
      return {};
    }
    case "confirm":
    case "reset": {
      const { data, error } = await client.auth.verifyOtp({
        email,
        token: code,
        type: action === "reset" ? "recovery" : "signup",
      });
      if (error) authError(error);
      if (!data.session)
        throw new AccountError(400, "Код больше не действует.");
      if (action === "confirm") sessionCookies(headers, data.session);
      else {
        const changed = await client.auth.updateUser({ password });
        if (changed.error) authError(changed.error);
        const signedOut = await client.auth.signOut();
        if (signedOut.error) authError(signedOut.error);
        sessionCookies(headers, null);
      }
      return {};
    }
    case "logout": {
      const token = access ?? (await renewed());
      if (token) {
        const { error } = await client.auth.admin.signOut(token, "local");
        if (
          error &&
          error.status !== 401 &&
          error.status !== 403 &&
          error.status !== 404
        )
          authError(error);
      }
      sessionCookies(headers, null);
      return {};
    }
    case "session":
    case "profile": {
      const getProfile = async (jwt: string) => {
        // Always provide the user's token here: profile access goes through PostgREST RLS.
        const verified = await client.auth.getUser(jwt);
        if (verified.error || !verified.data.user) {
          return {
            status:
              verified.error?.status === 403
                ? 401
                : (verified.error?.status ?? 401),
            data: null,
            error: verified.error,
          };
        }
        const owner = verified.data.user.id;
        const scoped = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
          accessToken: async () => jwt,
        });
        const table = scoped.from("profiles");
        if (action === "session")
          return table.select("*").eq("id", owner).single();
        const name = field("name").trim(),
          avatar = field("avatar"),
          goal = field("goal");
        if (
          !name ||
          Array.from(name).length > 64 ||
          !["cat", "fox", "koala", "panda"].includes(avatar) ||
          !["", "study", "work", "daily"].includes(goal)
        )
          throw new AccountError(400, "Проверьте имя, аватар и цель.");
        if (field("id") !== owner)
          throw new AccountError(409, "Аккаунт изменился. Обновите страницу.");
        return table
          .update({ display_name: name, avatar, goal: goal || null })
          .eq("id", owner)
          .select()
          .single();
      };
      let result = access ? await getProfile(access) : null;
      if (!result || result.status === 401) {
        const token = await renewed();
        if (!token && action === "session") return { profile: null };
        if (!token) throw new AccountError(401, "Войдите ещё раз.");
        result = await getProfile(token);
      }
      if (result.error) throw result.error;
      return { profile: result.data };
    }
    default:
      throw new AccountError(404, "Действие не найдено.");
  }
}

export async function onRequest(context: Context): Promise<Response> {
  const headers = new Headers({
    "Cache-Control": "no-store, private",
    Vary: "Cookie",
  });
  try {
    return Response.json(await account(context, headers), { headers });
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
