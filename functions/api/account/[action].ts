import { cloudPlan } from "../../../server/supabase-plan.ts";
import { cloudGame } from "../../../server/supabase-game.ts";
import {
  createClient,
  type AuthError,
  type Session,
} from "@supabase/supabase-js";

import {
  AccountError,
  accountFields,
  accountResponse,
  cookie,
  invalidLogin,
  limited,
  loginFields,
  profileFields,
  tutorialStep,
  validateRegistration,
  validateRequest,
} from "../../../server/account-http.ts";

interface Bindings {
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
}
type Context = { request: Request; env: Bindings; params: { action: string } };
function authError(error: AuthError): never {
  if (error.message.includes("planner_login_limit"))
    throw new AccountError(429, limited);
  if (error.status === 429)
    throw new AccountError(429, "Слишком много запросов. Попробуйте позже.");
  if (error.code === "weak_password")
    throw new AccountError(400, "Выберите более надёжный пароль.");
  if (error.status && error.status >= 500)
    throw new AccountError(503, "Сервис аккаунтов временно недоступен.");
  throw new AccountError(400, "Проверьте введённые данные.");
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
  validateRequest(request, action);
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
  const body = await accountFields(request, action);
  const { field } = body;
  const { handle, password } = ["register", "login"].includes(action)
    ? loginFields(field)
    : { handle: "", password: "" };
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
      validateRegistration(password, field("repeat"));
      if (!ip)
        throw new AccountError(503, "Не удалось проверить адрес подключения.");
      const slot = await client.rpc("account_reserve_registration", {
        client_ip: ip,
      });
      if (slot.error) throw slot.error;
      if (!slot.data)
        throw new AccountError(
          429,
          "Слишком много регистраций. Повторите через 15 минут.",
        );
      if (await lookup()) throw new AccountError(409, "Этот логин уже занят.");
      // Only the server may choose and confirm a synthetic Auth identifier.
      // Do not accept an email, role or metadata supplied by the browser.
      const email = `${crypto.randomUUID()}@planner.invalid`;
      const { data: created, error } = await client.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { login: handle },
      });
      if (error) {
        if (await lookup())
          throw new AccountError(409, "Этот логин уже занят.");
        authError(error);
      }
      // Admin creation doesn't issue a session. Sign in with the user's
      // password and return only that user's session cookies.
      const { data } = await client.auth.signInWithPassword({ email, password });
      if (!created.user || !data.session || data.user?.id !== created.user.id)
        throw new AccountError(
          503,
          "Аккаунт создан. Не удалось войти автоматически. Войдите по логину и паролю.",
        );
      sessionCookies(headers, data.session);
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
    case "game":
    case "plan":
    case "tutorial":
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
        if (action === "game" || action === "plan" || action === "tutorial") {
          // A refresh may have attached a user token to client. Keep these RPCs server-only.
          const service = createClient(
            env.SUPABASE_URL,
            env.SUPABASE_SECRET_KEY,
            {
              auth: {
                persistSession: false,
                autoRefreshToken: false,
                detectSessionInUrl: false,
              },
            },
          );
          if (action === "tutorial") {
            const step = tutorialStep(field, owner);
            const current = await cloudPlan(service, owner, { id: owner });
            if ("revision" in current)
              await cloudPlan(service, owner, {
                id: owner,
                revision: current.revision,
                write: crypto.randomUUID(),
                patch: { lesson: { step, examples: null } },
              });
            return { status: 200, data: {}, error: null };
          }
          if (
            action === "game" &&
            ["create", "begin", "timer"].includes(field("type"))
          )
            throw new AccountError(
              400,
              "Обновите планировщик до новой версии.",
            );
          return {
            status: 200,
            data:
              action === "plan"
                ? await cloudPlan(service, owner, body.values)
                : await cloudGame(service, owner, body.values),
            error: null,
          };
        }
        const scoped = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
          accessToken: async () => jwt,
        });
        const table = scoped.from("profiles");
        const columns =
          "id,login,display_name,avatar,planning_areas,tutorial,profile_version";
        if (action === "session")
          return table.select(columns).eq("id", owner).single();
        let update = table.update(profileFields(body, owner)).eq("id", owner);
        if (body.values.version !== undefined)
          update = update.eq("profile_version", body.values.version);
        const result = await update.select(columns).maybeSingle();
        if (!result.error && !result.data)
          throw new AccountError(409, "Профиль изменён. Откройте его заново.");
        return result;
      };
      let result = access ? await getProfile(access) : null;
      if (!result || result.status === 401) {
        const token = await renewed();
        if (!token && action === "session") return { profile: null };
        if (!token) throw new AccountError(401, "Войдите ещё раз.");
        result = await getProfile(token);
      }
      if (result.error) throw result.error;
      if (action === "plan" && result.data) return result.data;
      if (action === "tutorial") return {};
      if (action === "game" && result.data) return result.data;
      return { profile: result.data, sync: true };
    }
    default:
      throw new AccountError(404, "Действие не найдено.");
  }
}

export function onRequest(context: Context): Promise<Response> {
  return accountResponse((headers) => account(context, headers));
}
