import type {
  Category,
  GameAction,
  GameView,
  Item,
  Quest,
  TimerReport,
} from "../src/shared/game.ts";
import {
  advance,
  freshSession,
  validMinutes,
  type Durations,
  type Session,
} from "../src/features/timer/pomodoro.ts";
import { AccountError } from "./account-http.ts";

interface Totals {
  tasks: number;
  cycles: number;
  pomodoros?: number;
  purchases?: number;
  workMs: number;
  earned: string[];
}
interface Clock {
  run: string;
  sequence: number;
  at: number;
  running: boolean;
  offset?: number;
  elapsed: number;
  minutes: Durations;
  session: Session;
}
export interface Wallet {
  version: number;
  balance: number;
  progress: Record<string, Totals>;
  inventory: string[];
  equipped: GameView["equipped"];
  clock: Clock | null;
}
export interface Snapshot {
  wallet: Wallet;
  quests: Quest[];
  items: Item[];
  counted: boolean;
}
export interface Changes {
  wallet: Wallet;
  task?: string;
  operations: { key: string; amount: number }[];
}
export function emptyWallet(): Wallet {
  return {
    version: 0,
    balance: 0,
    progress: {},
    inventory: [],
    equipped: {},
    clock: null,
  };
}
function invalid(): never {
  throw new AccountError(400, "Проверьте параметры действия.");
}
function identifier(input: unknown) {
  if (typeof input !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(input))
    invalid();
  return input;
}
function actionOf(input: Record<string, unknown>): GameAction {
  const { type, minutes, running, elapsed, at, sequence } = input;
  switch (type) {
    case "state":
      return { type };
    case "create":
      return { type, task: identifier(input.task) };
    case "buy":
    case "equip":
      return { type, item: identifier(input.item) };
    case "remove":
      if (
        typeof input.category !== "string" ||
        !["coat", "hat", "neck", "clothes", "room"].includes(input.category)
      )
        invalid();
      return { type, category: input.category as Category };
    case "begin":
    case "timer": {
      const m = minutes as Durations;
      if (
        !m ||
        !validMinutes(m.work, "work") ||
        !validMinutes(m.short, "short") ||
        !validMinutes(m.long, "long") ||
        typeof elapsed !== "number" ||
        !Number.isSafeInteger(elapsed) ||
        elapsed < 0 ||
        typeof at !== "number" ||
        !Number.isSafeInteger(at) ||
        typeof sequence !== "number" ||
        !Number.isSafeInteger(sequence) ||
        sequence < 0 ||
        typeof running !== "boolean" ||
        (type === "begin" && (elapsed !== 0 || !running))
      )
        invalid();
      return {
        type,
        run: identifier(input.run),
        at,
        sequence,
        elapsed,
        running,
        minutes: { work: m.work, short: m.short, long: m.long },
      };
    }
    default:
      invalid();
  }
}

export function gameCommand(owner: string, input: Record<string, unknown>) {
  if (input.id !== owner)
    throw new AccountError(409, "Аккаунт изменился. Обновите страницу.");
  const action = actionOf(input);
  let formatter: Intl.DateTimeFormat;
  try {
    if (typeof input.zone !== "string" || input.zone.length > 80) invalid();
    formatter = new Intl.DateTimeFormat("sv-SE", {
      timeZone: input.zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    throw new AccountError(400, "Проверьте часовой пояс.");
  }
  return {
    action,
    prior: input.prior,
    day: (ms: number) => formatter.format(ms),
  };
}
// Run ids share the per-account creation ledger. A task identifier cannot
// contain a colon, so a retried begin can never collide with a task or restart a run.
export function creationKey(action: GameAction) {
  if (action.type === "begin") return "timer:" + action.run;
  return action.type === "create" ? action.task : null;
}
function weekOf(day: string) {
  const monday = new Date(day + "T00:00:00Z");
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

// Split even a delayed heartbeat at local midnight. A civil day need not be 24 hours.
function recordWork(
  start: number,
  end: number,
  day: (ms: number) => string,
  add: (key: string, ms: number) => void,
) {
  const first = day(start);
  if (first === day(end - 1)) return add(first, end - start);
  let low = start,
    high = end;
  while (high - low > 1) {
    const mid = Math.floor((high + low) / 2);
    if (day(mid) === first) low = mid;
    else high = mid;
  }
  add(first, high - start);
  add(day(high), end - high);
}

// Only the server advances phase boundaries. The browser sends the running
// stopwatch, never a number of earned minutes, rounds or coins.
function track(
  wallet: Wallet,
  report: TimerReport,
  now: number,
  work: (start: number, end: number) => void,
  finishRound: (at: number, fullCycle: boolean) => void,
) {
  const prev = wallet.clock;
  if (report.type === "begin") {
    // Only the server creates the starting point. Allow a small transport
    // delay, but a new run may not overlap time credited to the previous one.
    const at = Math.max(
      prev?.at ?? 0,
      report.at >= now - 2000 && report.at <= now ? report.at : now,
    );
    if (prev?.run === report.run) return false;
    const session = freshSession(report.minutes);
    wallet.clock = {
      run: report.run,
      sequence: report.sequence,
      at,
      offset: at - report.at,
      minutes: report.minutes,
      running: true,
      elapsed: 0,
      session: { ...session, started: true, endsAt: session.duration },
    };
    return true;
  }
  if (!prev || prev.run !== report.run || report.sequence <= prev.sequence)
    return false;
  // Queued pauses and resumes may arrive together after a reload. Preserve
  // their relative positions within the server-observed interval.
  const at = Math.max(prev.at, Math.min(now, report.at + (prev.offset ?? 0)));
  const delta = prev.running
    ? Math.max(
        0,
        Math.min(report.elapsed - prev.elapsed, at - prev.at, 86400000),
      )
    : 0;
  // Advance the watermark only by work actually reported. Two checkpoints
  // can arrive together when a background tab wakes up or the network stalls.
  const through = prev.at + delta;
  const stop = prev.elapsed + delta;
  while (prev.elapsed < stop) {
    const boundary = prev.session.endsAt!;
    const end = Math.min(stop, boundary);
    if (prev.session.phase === "work") {
      const realEnd = through - (stop - end);
      work(realEnd - (end - prev.elapsed), realEnd);
      if (end === boundary) finishRound(realEnd, prev.session.round === 4);
    }
    prev.session = advance(prev.session, prev.minutes, end);
    prev.elapsed = end;
  }
  prev.at = prev.running && report.running ? through : at;
  prev.minutes = report.minutes;
  prev.running = report.running;
  prev.sequence = report.sequence;
  return true;
}

function progress(totals: Totals | undefined, quest: Quest) {
  if (!totals) return 0;
  const value =
    quest.metric === "minutes"
      ? Math.floor(totals.workMs / 60000)
      : (totals[quest.metric] ?? 0);
  return Math.min(quest.target, value);
}

// Both databases run the same reducer under a transaction or version check.
export function applyGame(
  snapshot: Snapshot,
  command: ReturnType<typeof gameCommand>,
  now: number,
) {
  const { wallet, quests } = snapshot;
  const items = snapshot.items.filter(
    (item) => !item.retired || wallet.inventory.includes(item.id),
  );
  const { action, day } = command;
  const changes: Changes = { wallet, operations: [] };
  const today = day(now);
  let dirty = false;
  function post(key: string, amount: number) {
    if (wallet.balance + amount < 0)
      throw new AccountError(409, "Недостаточно монет");
    wallet.balance += amount;
    changes.operations.push({ key, amount });
  }
  function credit(
    date: string,
    field: Exclude<keyof Totals, "earned">,
    delta = 1,
  ) {
    for (const period of ["day", "week"] as const) {
      const key = period + ":" + (period === "day" ? date : weekOf(date));
      const totals = (wallet.progress[key] ??= {
        tasks: 0,
        cycles: 0,
        workMs: 0,
        earned: [],
      });
      totals[field] = (totals[field] ?? 0) + delta;
      for (const q of quests) {
        if (
          q.period !== period ||
          totals.earned.includes(q.id) ||
          progress(totals, q) < q.target
        )
          continue;
        post("reward:" + key + ":" + q.id, q.reward);
        totals.earned.push(q.id);
      }
    }
  }
  switch (action.type) {
    case "create":
      if (!snapshot.counted) {
        changes.task = action.task;
        credit(today, "tasks");
        dirty = true;
      }
      break;
    case "begin":
    case "timer":
      if (snapshot.counted) break;
      dirty = track(
        wallet,
        action,
        now,
        (a, b) =>
          recordWork(a, b, day, (date, ms) => credit(date, "workMs", ms)),
        (at, fullCycle) => {
          credit(day(at), "pomodoros");
          if (fullCycle) credit(day(at), "cycles");
        },
      );
      if (dirty && action.type === "begin") changes.task = creationKey(action)!;
      break;
    case "buy":
    case "equip": {
      const item = items.find((i) => i.id === action.item);
      if (!item) throw new AccountError(404, "Предмет не найден.");
      // Retrying a purchase after choosing another outfit must not put
      // the original item back on the pet.
      if (action.type === "buy" && wallet.inventory.includes(item.id)) break;
      if (
        command.prior !== undefined &&
        command.prior !== (wallet.equipped[item.category] ?? null)
      )
        throw new AccountError(
          409,
          "Выбор изменён на другом устройстве. Обновите магазин.",
        );
      if (!wallet.inventory.includes(item.id)) {
        if (action.type !== "buy")
          throw new AccountError(403, "Сначала купите предмет.");
        post("purchase:" + item.id, -item.price);
        wallet.inventory.push(item.id);
        if (
          item.price > 0 &&
          (["hat", "neck", "clothes"].includes(item.category) ||
            (item.category === "room" && item.is_bowl))
        )
          credit(today, "purchases");
      }
      wallet.equipped[item.category] = item.id;
      dirty = true;
      break;
    }
    case "remove":
      if (
        command.prior !== undefined &&
        command.prior !== (wallet.equipped[action.category] ?? null)
      )
        throw new AccountError(
          409,
          "Выбор изменён на другом устройстве. Обновите магазин.",
        );
      delete wallet.equipped[action.category];
      dirty = true;
      break;
  }
  const view: GameView = {
    balance: wallet.balance,
    inventory: wallet.inventory,
    equipped: wallet.equipped,
    items,
    quests: quests.map((q) => {
      const totals =
        wallet.progress[
          q.period + ":" + (q.period === "day" ? today : weekOf(today))
        ];
      return {
        ...q,
        progress: progress(totals, q),
        completed: totals?.earned.includes(q.id) ?? false,
      };
    }),
  };
  return { view, changes: dirty ? changes : null };
}
