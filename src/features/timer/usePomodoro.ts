import { useEffect, useState } from "react";
import {
  advance,
  freshSession,
  readDurations,
  settingsKey,
  type Durations,
} from "./pomodoro";

export function usePomodoro() {
  const [minutes, setMinutes] = useState(readDurations);
  const [session, setSession] = useState(() => freshSession(minutes));
  const [taskId, setTaskId] = useState<string | null>(null);
  useEffect(() => {
    if (session.endsAt === null) return;
    const sync = () =>
      setSession((current) => advance(current, minutes, Date.now()));
    // Schedule only the phase transition here. Only the dial needs a ticking display.
    const wait = Math.min(
      2_147_483_647,
      Math.max(0, session.endsAt - Date.now()),
    );
    const interval = window.setInterval(sync, Math.max(1, wait));
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [session.endsAt, minutes]);

  function toggle() {
    const now = Date.now();
    setSession((previous) => {
      const current = advance(previous, minutes, now);
      return current.endsAt === null
        ? { ...current, endsAt: now + current.remaining }
        : { ...current, remaining: current.endsAt - now, endsAt: null };
    });
  }
  function startTask(id: string) {
    const fresh = freshSession(minutes);
    setTaskId(id);
    setSession({ ...fresh, endsAt: Date.now() + fresh.duration });
  }
  function saveMinutes(next: Durations) {
    window.localStorage.setItem(settingsKey, JSON.stringify(next));
    setSession((previous) => {
      const current = advance(previous, minutes, Date.now());
      if (current.endsAt !== null || current.remaining !== current.duration)
        return current;
      const duration = next[current.phase] * 60_000;
      return { ...current, duration, remaining: duration };
    });
    setMinutes(next);
  }
  return {
    session,
    minutes,
    taskId,
    setTaskId,
    startTask,
    saveMinutes,
    toggle,
    reset: () => setSession(freshSession(minutes)),
  };
}
