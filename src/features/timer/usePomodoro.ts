import { useContext } from "react";
import { AccountPlan } from "../account/planClient";
import { useAccountTimer } from "./useAccountTimer";
import { readSuspended, startClock } from "./workClock";
import type { TimerReport } from "../../shared/game";
import { usePlannerStorage } from "../../shared/plannerStorage";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  advance,
  freshSession,
  readDurations,
  reviewBoundary,
  settingsKey,
  type Durations,
  type Phase,
  type Session,
} from "./pomodoro";
import type { Task } from "../tasks/types";
import type { useTasks } from "../tasks/useTasks";
import { toggleTask } from "../tasks/taskModel";
import workSound from "./sounds/work.mp3";
import restSound from "./sounds/rest.mp3";

export function usePomodoro(
  store: ReturnType<typeof useTasks>,
  report?: (sample: TimerReport) => void,
  practice = false,
) {
  const storage = usePlannerStorage();
  const [minutes, setMinutes] = useState(() => readDurations(storage));
  const tabKey = storage.key("study-planner.pomodoro.suspended");
  const [resume] = useState(() => (report ? readSuspended(tabKey) : null));
  const [session, setSession] = useState(
    () => resume?.session ?? freshSession(minutes),
  );
  const [taskId, setTaskId] = useState<string | null>(resume?.taskId ?? null);
  const [reviewing, setReviewing] = useState(resume?.reviewing ?? false);
  const latest = useRef(session);
  const audio = useRef<HTMLAudioElement | null>(null);
  // Start of the running interval that has not yet been added to actual_minutes.
  const since = useRef<number | null>(null);
  const selected = store.tasks.find((task) => task.id === taskId);

  function playCue(phase: Phase) {
    const player = (audio.current ??= new Audio());
    player.src = phase === "work" ? workSound : restSound;
    void player.play().catch(() => {
      /* Allow silent timers. */
    });
  }
  const client = useContext(AccountPlan);
  const shared = useAccountTimer(practice ? null : client, store, playCue);
  const clock = useRef<ReturnType<typeof startClock> | null>(null);
  if (resume && report && !clock.current && session === resume.session)
    clock.current = startClock(Date.now(), minutes, report, resume.position);
  function update(next: Session, at = Date.now(), restart = false) {
    if (clock.current) {
      clock.current.sample(at, !restart && next.endsAt !== null, minutes);
      if (!next.started || restart) clock.current = null;
    }
    if (!clock.current && report && next.endsAt !== null)
      clock.current = startClock(at, minutes, report);
    latest.current = next;
    setSession(next);
  }
  function record(end: number, completion?: Task): boolean {
    const id = completion?.id ?? taskId;
    const start = since.current;
    const elapsed =
      !practice && id === taskId && start !== null
        ? Math.max(0, end - start)
        : 0;
    if (!id || (!elapsed && !completion)) return true;
    const saved = store.change((tasks) => {
      const withTime = elapsed
        ? tasks.map((task) => {
            if (task.id !== id || start === null) return task;
            // Another tab may have confirmed completion while this timer was asleep.
            const stop = task.completed
              ? task.completed_at
                ? Math.min(end, Date.parse(task.completed_at))
                : start
              : end;
            const delta = Math.max(0, stop - start);
            return {
              ...task,
              actual_minutes:
                (Math.round(task.actual_minutes * 60_000) + delta) / 60_000,
            };
          })
        : tasks;
      return completion &&
        withTime.find((t) => t.id === id)?.completed === completion.completed
        ? toggleTask(withTime, id)
        : withTime;
    });
    if (saved && id === taskId && start !== null) since.current = end;
    return saved;
  }
  function sync(now: number) {
    const current = latest.current;
    if (current.endsAt === null || now < current.endsAt) return true;
    const boundary =
      !practice && selected?.estimated_minutes && since.current !== null
        ? reviewBoundary(
            current,
            minutes,
            since.current,
            selected.actual_minutes,
            selected.estimated_minutes,
            now,
          )
        : null;
    const end = boundary ?? now;
    if (!record(end)) return false;
    const next = advance(current, minutes, end);
    if (boundary !== null) {
      since.current = null;
      update({ ...next, endsAt: null }, end);
      setReviewing(true);
    } else {
      update(next, end);
      playCue(next.phase);
    }
    return true;
  }
  const onClock = useEffectEvent(() => sync(Date.now()));
  function pulse() {
    const now = Date.now();
    const current = latest.current;
    if (current.endsAt !== null && sync(now) && current === latest.current)
      clock.current?.sample(now, true, minutes);
  }
  const heartbeat = useEffectEvent(pulse);
  const checkpoint = useEffectEvent(() => {
    const now = Date.now();
    pulse();
    if (sync(now)) record(now);
  });
  function suspend() {
    const now = Date.now();
    if (!sync(now)) return;
    const current = latest.current;
    if (current.endsAt !== null) {
      record(now);
      since.current = null;
      update(
        { ...current, remaining: current.endsAt - now, endsAt: null },
        now,
      );
    }
  }
  function saveForReload() {
    suspend();
    try {
      if (clock.current && latest.current.started) {
        sessionStorage.setItem(
          tabKey,
          JSON.stringify({
            session: latest.current,
            position: clock.current.position(),
            taskId,
            reviewing,
          }),
        );
      } else sessionStorage.removeItem(tabKey);
    } catch {
      /* The server still receives the last stopwatch sample. */
    }
  }
  const saveOnHide = useEffectEvent(saveForReload);
  useEffect(() => {
    try {
      sessionStorage.removeItem(tabKey);
    } catch {
      /* Optional storage */
    }
    const save = () => saveOnHide();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [tabKey]);
  // Account changes unmount the planner while the browser stays open.
  useEffect(() => () => checkpoint(), []);
  useEffect(() => {
    if (session.endsAt === null) return;
    const tick = () => onClock();
    const onVisibility = () => (document.hidden ? checkpoint() : heartbeat());
    const wait = Math.max(1, session.endsAt - Date.now());
    const interval = window.setInterval(tick, wait);
    const checkpoints = window.setInterval(heartbeat, 15000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.clearInterval(checkpoints);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session.endsAt]);
  const finishExternal = useEffectEvent(() => {
    if (selected?.completed && since.current !== null && !record(Date.now()))
      return;
    since.current = null;
    setTaskId(null);
    setReviewing(false);
    update(freshSession(minutes));
  });
  useEffect(() => {
    if (store.ready && taskId && (!selected || selected.completed)) {
      finishExternal();
    }
  }, [taskId, selected, store.ready]);

  function toggle() {
    const now = Date.now();
    const wasRunning = latest.current.endsAt !== null;
    if (reviewing || !sync(now)) return;
    const current = latest.current;
    if (wasRunning) {
      if (current.endsAt === null || !record(now)) return;
      since.current = null;
      update(
        { ...current, remaining: current.endsAt - now, endsAt: null },
        now,
      );
    } else {
      since.current = taskId ? now : null;
      if (!current.started) playCue(current.phase);
      update(
        { ...current, started: true, endsAt: now + current.remaining },
        now,
      );
    }
  }
  function selectTask(id: string | null, restart = false) {
    const now = Date.now();
    if (!sync(now) || !record(now)) return;
    setReviewing(false);
    setTaskId(id);
    if (restart) {
      const fresh = freshSession(minutes);
      playCue("work");
      update(
        { ...fresh, started: true, endsAt: now + fresh.duration },
        now,
        true,
      );
    }
    since.current = id && latest.current.endsAt !== null ? now : null;
  }
  function reset() {
    const now = Date.now();
    if (!sync(now) || !record(now)) return;
    since.current = null;
    setReviewing(false);
    update(freshSession(minutes));
  }
  function toggleCompletion(task: Task) {
    const now = Date.now();
    if (task.id === taskId && !sync(now)) return false;
    if (!record(now, task)) return false;
    if (task.id === taskId) {
      since.current = null;
      setTaskId(null);
      setReviewing(false);
      update(freshSession(minutes));
    }
    return true;
  }
  function continueCycle() {
    const current = latest.current;
    const now = Date.now();
    setReviewing(false);
    since.current = now;
    update({ ...current, endsAt: now + current.remaining }, now);
    playCue(current.phase);
  }
  function saveMinutes(next: Durations) {
    if (!sync(Date.now()))
      throw new Error("Не удалось сохранить время задачи.");
    storage.setItem(settingsKey, JSON.stringify(next));
    if (!latest.current.started) update(freshSession(next));
    clock.current?.sample(Date.now(), latest.current.endsAt !== null, next);
    setMinutes(next);
  }
  if (shared) return shared;
  return {
    session,
    pulse,
    suspend,
    saveForReload,
    minutes,
    taskId,
    reviewTask: reviewing ? selected : null,
    setTaskId: selectTask,
    startTask: (id: string) => selectTask(id, true),
    saveMinutes,
    toggle,
    reset,
    toggleCompletion,
    continueCycle,
  };
}
