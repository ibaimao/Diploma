import { AccountPlan, gameUpdate } from "../account/planClient";
import { useContext, useCallback, useEffect, useRef, useState } from "react";
import type { GameAction, GameView, TimerReport } from "../../shared/game";
import { usePlannerStorage } from "../../shared/plannerStorage";
import { message } from "../account/api";

const pendingKey = "study-planner.pending-creations";
// Persist before queuing the HTTP request. A navigation can cancel a pending
// promise before keepalive fetch even starts. Acknowledge each report separately
// so concurrent tabs cannot overwrite one another's unsent samples.
function timerOutbox(prefix: string, legacy: boolean) {
  const waiting = new Map<string, TimerReport>();
  try {
    for (const key of legacy ? Object.keys(localStorage) : []) {
      if (!key.startsWith(prefix)) continue;
      const report = JSON.parse(localStorage.getItem(key) ?? "null");
      if (report?.type === "begin" || report?.type === "timer")
        waiting.set(key, report);
    }
  } catch {
    /* Continue with an in-memory queue if storage is unavailable. */
  }
  return {
    add(report: TimerReport) {
      const key = prefix + report.run + "." + report.sequence;
      waiting.set(key, report);
      try {
        localStorage.setItem(key, JSON.stringify(report));
      } catch {
        /* In memory */
      }
    },
    entries() {
      return Array.from(waiting).sort(([, a], [, b]) =>
        a.run === b.run ? a.sequence - b.sequence : a.at - b.at,
      );
    },
    acknowledge(key: string) {
      waiting.delete(key);
      try {
        localStorage.removeItem(key);
      } catch {
        /* Replays are idempotent. */
      }
    },
  };
}

export function useGame(accountId: string | undefined, visible: boolean) {
  const storage = usePlannerStorage();
  const plan = useContext(AccountPlan);
  const [view, setView] = useState<GameView>();
  const [error, setError] = useState("");
  const [reports] = useState(() =>
    timerOutbox(storage.key("study-planner.report."), !plan),
  );
  const latest = useRef<GameView | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  const pending = useRef(new Set<string>());
  function persist() {
    try {
      storage.setItem(pendingKey, JSON.stringify([...pending.current]));
    } catch {
      /* The game service can still be online. */
    }
  }
  // Serialize timer transitions, purchases and refreshes in the order of the user actions.
  const send = useCallback(
    (action: GameAction) => {
      if (!accountId) return Promise.resolve(false);
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const timer = action.type === "begin" || action.type === "timer";
      if (timer) reports.add(action);
      const category =
        action.type === "buy" || action.type === "equip"
          ? latest.current?.items.find((i) => i.id === action.item)?.category
          : action.type === "remove"
            ? action.category
            : undefined;
      const prior = category
        ? (latest.current?.equipped[category] ?? null)
        : undefined;
      async function post(action: GameAction) {
        const response = await fetch("/api/account/game", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: accountId, zone, prior, ...action }),
          keepalive: true,
          signal: AbortSignal.timeout(10000),
        });
        if (!response.headers.get("content-type")?.includes("application/json"))
          throw new Error("Сервис заданий временно недоступен.");
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Не удалось обновить баланс.");
        if (action.type === "create") {
          pending.current.delete(action.task);
          persist();
        }
        latest.current = data;
        setView(data);
      }
      const run = queue.current.then(async () => {
        try {
          if (timer || action.type === "state") {
            for (const [key, sample] of reports.entries()) {
              await post(sample);
              reports.acknowledge(key);
            }
          }
          if (!timer) await post(action);
          setError("");
          return true;
        } catch (cause) {
          setError(message(cause));
          return false;
        }
      });
      queue.current = run.then(() => {});
      return run;
    },
    [accountId, storage, reports],
  );
  function created(task: string) {
    pending.current.add(task);
    persist();
    void send({ type: "create", task });
  }
  const refresh = useCallback(() => {
    void send({ type: "state" });
    for (const task of pending.current) void send({ type: "create", task });
  }, [send]);
  useEffect(() => {
    try {
      const tasks = JSON.parse(storage.getItem(pendingKey) ?? "[]");
      if (Array.isArray(tasks))
        pending.current = new Set(tasks.filter((t) => typeof t === "string"));
    } catch {
      /* The server is the source of truth. */
    }
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener(gameUpdate, refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(gameUpdate, refresh);
    };
  }, [storage, refresh]);
  useEffect(() => {
    if (!visible) return;
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      refresh();
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(
        schedule,
        Math.max(100, midnight.getTime() - Date.now() + 100),
      );
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [visible, refresh]);
  return {
    view,
    error,
    created,
    send,
    refresh,
    report: (r: TimerReport) => void send(r),
    flush: () => queue.current,
  };
}
