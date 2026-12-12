import type { TimerReport } from "../../shared/game";
import type { Durations } from "./pomodoro";

// This stopwatch includes running phases only. The server independently replays
// Pomodoro boundaries, so task estimates and manual completion never add coins.
export function startClock(
  at: number,
  minutes: Durations,
  emit: (report: TimerReport) => void,
) {
  const run = crypto.randomUUID();
  let elapsed = 0;
  let since: number | null = at;
  let sequence = 0;
  let settingsSent = minutes;
  emit({ type: "begin", run, sequence, at, elapsed, minutes, running: true });
  return (now: number, running: boolean, settings: Durations) => {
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
  };
}
