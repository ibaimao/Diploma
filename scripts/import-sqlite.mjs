// Operator-only. Run on a trusted host with the original database or a
// consistent backup. Never accept uploaded wallets from the public website.
import { DatabaseSync } from "node:sqlite";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { changePlan, emptyPlan } from "../server/plan.ts";

const [file, login, confirm] = process.argv.slice(2);
const {
  SUPABASE_URL: url,
  SUPABASE_SECRET_KEY: key,
  LOCAL_PASSWORD: password,
  BETA_PASSWORD: targetPassword,
} = process.env;
if (!file || !login || !url || !key || !password || !targetPassword)
  throw new Error("Укажите файл SQLite, логин и переменные из docs/BETA.md.");
const db = new DatabaseSync(file, { readOnly: true });
function source() {
  db.exec("BEGIN");
  const account = db
    .prepare("select * from accounts where normalized_login=?")
    .get(login.toLowerCase());
  if (
    !account ||
    !timingSafeEqual(
      scryptSync(password, account.password_salt, 64),
      account.password_hash,
    )
  )
    throw new Error("Проверьте логин и пароль исходной записи.");
  const rows = (table) =>
    db
      .prepare("select 1 from sqlite_master where type='table' and name=?")
      .get(table)
      ? db
          .prepare("select * from " + table + " where account_id=?")
          .all(account.id)
      : [];
  const state = JSON.parse(rows("account_plans")[0]?.state ?? "null");
  const tasks =
    state?.tasks ?? JSON.parse(rows("unplaced_tasks")[0]?.payload ?? "[]");
  const old = rows("game_wallets")[0];
  const bundle = {
    name: account.display_name,
    avatar: account.avatar,
    areas: JSON.parse(account.planning_areas ?? "[]"),
    wallet: {
      balance: old?.balance ?? 0,
      inventory: JSON.parse(old?.inventory ?? "[]"),
      equipped: JSON.parse(old?.equipped ?? "{}"),
      progress: JSON.parse(old?.progress ?? "{}"),
    },
    operations: rows("game_operations").map(
      ({ operation_key, amount, created_at }) => ({
        operation_key,
        amount,
        created_at,
      }),
    ),
    creations: rows("game_creations").map((r) => r.task_id),
    history: rows("pomodoro_log").map(({ account_id, ...s }) => ({
      ...s,
      finished: !!s.finished,
    })),
  };
  return { id: account.id, tasks, state, bundle, step: account.tutorial };
}
const local = (() => {
  try {
    return source();
  } finally {
    db.close();
  }
})();
const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};
const service = createClient(url, key, options);
async function rpc(name, params) {
  const result = await service.rpc(name, params);
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
// Prove possession of both accounts. Matching display names are insufficient.
const email = await rpc("account_login_email", { handle: login });
if (!email)
  throw new Error("Сначала создайте аккаунт в бете с тем же логином.");
const auth = createClient(url, key, options);
const { data, error } = await auth.auth.signInWithPassword({
  email,
  password: targetPassword,
});
if (error || !data.user)
  throw new Error("Не удалось подтвердить вход в аккаунт беты.");
const owner = data.user.id;
await auth.auth.signOut({ scope: "local" });
const old = await rpc("plan_read", { p_user: owner });
const state = old.state ?? emptyPlan(old.step);
const patch = {
  importing: true,
  tasks: local.tasks,
  events: local.state?.events ?? [],
  ...(local.state?.minutes ? { minutes: local.state.minutes } : {}),
};
const { row } = changePlan(
  { revision: old.revision, state },
  { patch, write: crypto.randomUUID(), revision: old.revision },
  Date.now(),
);
if (old.step === "welcome" && old.revision === 0 && local.step)
  row.state.lesson = local.state?.lesson ?? {
    step: local.step,
    examples: null,
  };
console.log("Исходный аккаунт", local.id, "Подтверждённый аккаунт беты", owner);
console.log(
  "В копии задач",
  patch.tasks.length,
  "событий",
  patch.events.length,
  "монет",
  local.bundle.wallet.balance,
);
if (confirm !== owner) {
  console.log(
    "Предпросмотр. Для переноса укажите ID подтверждённого аккаунта последним аргументом.",
  );
  if (confirm) process.exitCode = 1;
} else {
  const result = await rpc("plan_import_sqlite", {
    p_user: owner,
    p_source: local.id,
    p_login: login,
    p_revision: old.revision,
    p_state: row.state,
    p_bundle: local.bundle,
  });
  console.log(
    "Перенос завершён. Изменение баланса",
    result.change,
    "Баланс",
    result.balance,
  );
}
