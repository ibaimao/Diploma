import {
  unplacedRequest,
  emptyPlan,
  stalePlan,
} from "../../../server/unplaced.ts";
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
      if (await lookup()) throw new AccountError(409, "Этот логин уже занят.");
      const { data, error } = await client.auth.signUp({
        // Supabase password accounts need an identifier in email format.
        email: `${crypto.randomUUID()}@planner.invalid`,
        password,
        options: { data: { login: handle } },
      });
      if (error) {
        if (await lookup())
          throw new AccountError(409, "Этот логин уже занят.");
        authError(error);
      }
      if (!data.session)
        throw new AccountError(
          503,
          "Не удалось открыть сессию. Проверьте настройки регистрации Supabase.",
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
    case "unplaced":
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
        if (action === "game") {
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
          return {
            status: 200,
            data: await cloudGame(service, owner, body.values),
            error: null,
          };
        }
        const scoped = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
          accessToken: async () => jwt,
        });
        if (action === "unplaced") {
          const table = scoped.from("unplaced_tasks");
          const input = unplacedRequest(body.values, owner);
          if (!input)
            return table
              .select("revision,payload")
              .eq("account_id", owner)
              .maybeSingle();
          const { revision, payload } = input;
          const query =
            revision === 0
              ? table.insert({ account_id: owner, revision: 1, payload })
              : table
                  .update({ revision: revision + 1, payload })
                  .eq("account_id", owner)
                  .eq("revision", revision);
          const result = await query.select("revision").maybeSingle();
          if (result.error?.code === "23505" || (!result.error && !result.data))
            throw stalePlan();
          return result;
        }
        const table = scoped.from("profiles");
        const columns = "id,login,display_name,avatar,planning_areas,tutorial";
        if (action === "tutorial")
          return table
            .update({ tutorial: tutorialStep(field, owner) })
            .eq("id", owner)
            .select("id")
            .single();
        if (action === "session")
          return table.select(columns).eq("id", owner).single();
        return table
          .update(profileFields(body, owner))
          .eq("id", owner)
          .select(columns)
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
      if (action === "unplaced") return result.data ?? emptyPlan;
      if (action === "tutorial") return {};
      if (action === "game" && result.data) return result.data;
      return { profile: result.data };
    }
    default:
      throw new AccountError(404, "Действие не найдено.");
  }
}

export function onRequest(context: Context): Promise<Response> {
  return accountResponse((headers) => account(context, headers));
}
