import { useCallback, useEffect, useRef, useState } from "react";
import {
  advance,
  freshSession,
  readDurations,
  settingsKey,
  type Durations,
  type Phase,
  type Session,
} from "./pomodoro";
import workSound from "./sounds/work.mp3";
import restSound from "./sounds/rest.mp3";

export function usePomodoro() {
  const [minutes, setMinutes] = useState(readDurations);
  const [session, setSession] = useState(() => freshSession(minutes));
  const [taskId, setTaskId] = useState<string | null>(null);
  const latest = useRef(session);
  const audio = useRef<HTMLAudioElement | null>(null);

  function playCue(phase: Phase) {
    // Reuse the player first activated by the user's Start gesture for later breaks.
    const player = (audio.current ??= new Audio());
    player.src = phase === "work" ? workSound : restSound;
    void player.play().catch(() => { /* The timer also works with audio blocked. */ });
  }

  function update(next: Session) {
    latest.current = next;
    setSession(next);
  }

  const sync = useCallback((now: number) => {
    const current = latest.current;
    const next = advance(current, minutes, now);
    if (next !== current) {
      update(next);
      playCue(next.phase);
    }
    return next;
  }, [minutes]);

  useEffect(() => {
    if (session.endsAt === null) return;
    const onClock = () => sync(Date.now());
    const wait = Math.min(
      2_147_483_647,
      Math.max(1, session.endsAt - Date.now()),
    );
    const interval = window.setInterval(onClock, wait);
    window.addEventListener("focus", onClock);
    document.addEventListener("visibilitychange", onClock);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onClock);
      document.removeEventListener("visibilitychange", onClock);
    };
  }, [session.endsAt, sync]);

  function toggle() {
    const now = Date.now();
    const current = sync(now);
    if (current.endsAt === null) {
      if (!current.started) playCue(current.phase);
      update({ ...current, started: true, endsAt: now + current.remaining });
    } else {
      update({ ...current, remaining: current.endsAt - now, endsAt: null });
    }
  }
  function startTask(id: string) {
    const fresh = freshSession(minutes);
    setTaskId(id);
    playCue("work");
    update({ ...fresh, started: true, endsAt: Date.now() + fresh.duration });
  }
  function saveMinutes(next: Durations) {
    window.localStorage.setItem(settingsKey, JSON.stringify(next));
    const current = sync(Date.now());
    if (!current.started) {
      update(freshSession(next));
    }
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
    reset: () => update(freshSession(minutes)),
  };
}
