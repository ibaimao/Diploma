import { useEffect, useRef, useSyncExternalStore } from "react";
import type { PlanClient } from "../account/planClient";
import { defaults, freshSession, type Durations, type Phase } from "./pomodoro";
import type { useTasks } from "../tasks/useTasks";
import type { Task } from "../tasks/types";
import { toggleTask } from "../tasks/taskModel";

const idle = () => null;
const none = () => () => {};
export function useAccountTimer(
  client: PlanClient | null,
  store: ReturnType<typeof useTasks>,
  cue: (phase: Phase) => void,
) {
  useSyncExternalStore(client?.subscribe ?? none, client?.status ?? idle);
  const timer = client?.plan.timer;
  const minutes = client?.plan.minutes ?? defaults;
  const taskId = timer?.taskId ?? null;
  const session = timer?.session ?? freshSession(minutes);
  const endsAt =
    session.endsAt !== null ? session.endsAt - (client?.offset ?? 0) : null;
  const previous = useRef(timer);
  useEffect(() => {
    const last = previous.current;
    previous.current = timer;
    if (
      timer &&
      timer.session.endsAt !== null &&
      (timer.run !== last?.run ||
        timer.session.phase !== last.session.phase ||
        last.reviewing)
    )
      cue(timer.session.phase);
  }, [timer, cue]);
  useEffect(() => {
    if (!client || endsAt === null) return;
    const pulse = () => client.command({ kind: "tick" });
    const heartbeat = window.setInterval(pulse, 15000);
    const boundary = window.setTimeout(
      pulse,
      Math.max(30, endsAt - Date.now() + 30),
    );
    window.addEventListener("focus", pulse);
    return () => {
      clearInterval(heartbeat);
      clearTimeout(boundary);
      window.removeEventListener("focus", pulse);
    };
  }, [client, endsAt]);
  if (!client) return null;
  const pause = () => {
    if (endsAt !== null) client.command({ kind: "pause" });
  };
  return {
    session: { ...session, endsAt },
    minutes,
    taskId,
    reviewTask: timer?.reviewing
      ? store.tasks.find((task) => task.id === taskId)
      : null,
    pulse: () => client.command({ kind: "tick" }),
    suspend: pause,
    saveForReload: pause,
    setTaskId: (id: string | null) =>
      client.command({ kind: "select", taskId: id }),
    startTask: (id: string) => client.command({ kind: "start", taskId: id }),
    saveMinutes: (next: Durations) => client.change({ minutes: next }),
    toggle: () =>
      client.command({ kind: endsAt === null ? "resume" : "pause" }),
    reset: () => client.command({ kind: "reset" }),
    toggleCompletion: (task: Task) =>
      store.change((tasks) =>
        tasks.find((t) => t.id === task.id)?.completed === task.completed
          ? toggleTask(tasks, task.id)
          : tasks,
      ),
    continueCycle: () => client.command({ kind: "resume" }),
  };
}
