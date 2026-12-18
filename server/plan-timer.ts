import type { Plan, TimerCommand, ActiveTimer } from "../src/shared/plan.ts";
import type { TimerReport } from "../src/shared/game.ts";
import {
  advance,
  defaults,
  freshSession,
  type Durations,
  type Phase,
} from "../src/features/timer/pomodoro.ts";
import { AccountError } from "./account-http.ts";

export interface Segment {
  run: string;
  sequence: number;
  taskId: string | null;
  phase: Phase;
  round: number;
  start: number;
  end: number;
  finished: boolean;
}

// One account has one stopwatch. Only server timestamps can add time. Persist
// each piece before a pause, task switch, reset or phase boundary, even offline
// between two visits. Never start endless unattended cycles on reopening.
export function updateTimer(
  plan: Plan,
  now: number,
  command: TimerCommand | undefined,
  previous: Durations,
) {
  const minutes = plan.minutes ?? defaults;
  const reports: TimerReport[] = [];
  const segments: Segment[] = [];
  const fresh = (taskId: string | null): ActiveTimer => ({
    taskId,
    run: null,
    at: now,
    sequence: 0,
    elapsed: 0,
    reviewing: false,
    session: freshSession(minutes),
  });
  let timer = plan.timer ?? fresh(null);
  const task = plan.tasks.find((t) => t.id === timer.taskId);
  const invalidTask = timer.taskId !== null && (!task || task.completed);
  const send = (type: TimerReport["type"], running: boolean) => {
    if (!timer.run) return;
    reports.push({
      type,
      run: timer.run,
      at: timer.at,
      elapsed: timer.elapsed,
      sequence: timer.sequence,
      running,
      minutes,
    });
  };
  if (
    command &&
    !["start", "select", "pause", "resume", "tick", "reset"].includes(
      command.kind,
    )
  )
    throw new AccountError(400, "Неизвестная команда таймера.");
  const restart = command?.kind === "start";
  const reset = command?.kind === "reset" || restart || invalidTask;
  if (timer.run) {
    const running = timer.session.endsAt !== null;
    // A long gap without a single heartbeat can finish the current phase,
    // but should not fabricate hours of work after closing all devices.
    const unattended =
      running && now - timer.at > 90_000 && now >= timer.session.endsAt!;
    const until = unattended ? timer.session.endsAt! : Math.max(timer.at, now);
    while (timer.session.endsAt !== null && timer.at < until) {
      const { phase, round, endsAt } = timer.session;
      const end = Math.min(until, endsAt);
      const delta = end - timer.at;
      const finished = end === endsAt;
      segments.push({
        run: timer.run,
        sequence: timer.sequence + 1,
        taskId: timer.taskId,
        phase,
        round,
        start: timer.at,
        end,
        finished,
      });
      // Task cards use the whole attached running time (including Pomodoro
      // breaks), while the game reducer counts work phases only.
      if (task)
        task.actual_minutes =
          (Math.round(task.actual_minutes * 60_000) + delta) / 60_000;
      timer.elapsed += delta;
      timer.at = end;
      timer.session = advance(timer.session, previous, end);
      if (
        finished &&
        phase === "work" &&
        task?.estimated_minutes &&
        task.actual_minutes > task.estimated_minutes &&
        !reset
      ) {
        timer.reviewing = true;
        break;
      }
    }
    const resume = command?.kind === "resume" && !running;
    if (resume) timer.reviewing = false;
    const keepRunning =
      !reset &&
      !timer.reviewing &&
      !unattended &&
      command?.kind !== "pause" &&
      (running || resume);
    if (!running) timer.at = Math.max(timer.at, now);
    const remaining =
      timer.session.endsAt === null
        ? timer.session.remaining
        : timer.session.endsAt - timer.at;
    timer.session = {
      ...timer.session,
      remaining,
      endsAt: keepRunning ? timer.at + remaining : null,
    };
    timer.sequence++;
    send("timer", keepRunning);
  }
  if (reset || !timer.run) timer = fresh(invalidTask ? null : timer.taskId);
  if (command?.kind === "select" || command?.kind === "start") {
    if (
      command.taskId !== null &&
      !plan.tasks.some((t) => t.id === command.taskId && !t.completed)
    )
      throw new AccountError(409, "Задача уже выполнена или удалена.");
    timer.taskId = command.taskId;
    timer.reviewing = false;
  }
  if (!timer.run && (restart || command?.kind === "resume")) {
    timer.run = crypto.randomUUID();
    timer.session = {
      ...timer.session,
      started: true,
      endsAt: now + timer.session.duration,
    };
    send("begin", true);
  }
  plan.timer = timer.run || timer.taskId ? timer : null;
  return { reports, segments };
}
