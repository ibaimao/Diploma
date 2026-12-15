import type { TimerReport } from "../../shared/game";
import type { Durations, Session } from "./pomodoro";

type Position = Pick<TimerReport, "run" | "sequence" | "elapsed">;
export interface Suspended {
  session: Session;
  position: Position;
  taskId: string | null;
  reviewing: boolean;
}

// Only the tab that suspended the timer can resume it after a reload.
// Never include the time spent loading the app or outside the planner.
export function readSuspended(key: string): Suspended | null {
  try {
    const saved: Suspended = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      saved?.session.started &&
      saved.session.endsAt === null &&
      saved.session.remaining > 0 &&
      saved.session.remaining <= saved.session.duration &&
      ["work", "short", "long"].includes(saved.session.phase) &&
      typeof saved.position.run === "string" &&
      Number.isSafeInteger(saved.position.elapsed) &&
      Number.isSafeInteger(saved.position.sequence)
    )
      return saved;
  } catch {
    /* Timer still works without session storage. */
  }
  return null;
}

// This stopwatch includes running phases only. The server independently replays
// Pomodoro boundaries, so task estimates and manual completion never add coins.
export function startClock(
  at: number,
  minutes: Durations,
  emit: (report: TimerReport) => void,
  resume?: Position,
) {
  const run = resume?.run ?? crypto.randomUUID();
  let elapsed = resume?.elapsed ?? 0;
  let since: number | null = resume ? null : at;
  let sequence = resume?.sequence ?? 0;
  let settingsSent = minutes;
  if (!resume)
    emit({ type: "begin", run, sequence, at, elapsed, minutes, running: true });
  function sample(now: number, running: boolean, settings: Durations) {
    if (since === now && running && settings === settingsSent) return;
    settingsSent = settings;
    if (since !== null) elapsed += Math.max(0, now - since);
    since = running ? now : null;
    emit({
      type: "timer",
      run,
      sequence: ++sequence,
      at: now,
      elapsed,
      minutes: settings,
      running,
    });
  }
  return { sample, position: () => ({ run, elapsed, sequence }) };
}
