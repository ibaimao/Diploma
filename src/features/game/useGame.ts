import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAction, GameView, TimerReport } from "../../shared/game";
import { usePlannerStorage } from "../../shared/plannerStorage";
import { message } from "../account/api";

const pendingKey = "study-planner.pending-creations";
export function useGame(accountId: string | undefined, visible: boolean) {
  const storage = usePlannerStorage();
  const [view, setView] = useState<GameView>();
  const [error, setError] = useState("");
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
      const run = queue.current.then(async () => {
        try {
          const response = await fetch("/api/account/game", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: accountId, zone, ...action }),
            keepalive: true,
            signal: AbortSignal.timeout(10000),
          });
          if (
            !response.headers.get("content-type")?.includes("application/json")
          )
            throw new Error("Сервис заданий временно недоступен.");
          const data = await response.json();
          if (!response.ok)
            throw new Error(data.error || "Не удалось обновить баланс.");
          if (action.type === "create") {
            pending.current.delete(action.task);
            persist();
          }
          setView(data);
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
    [accountId, storage],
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
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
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
