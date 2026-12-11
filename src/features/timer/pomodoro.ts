export type Phase = "work" | "short" | "long";
export type Durations = Record<Phase, number>;
export const defaults: Durations = { work: 25, short: 5, long: 15 };
export const settingsKey = "study-planner.pomodoro.minutes";

export const limits: Durations = { work: 60, short: 60, long: 90 };

export function validMinutes(value: unknown, phase: Phase): value is number {
  return (
    typeof value === "number" &&
    value > 0 &&
    Number.isSafeInteger(value) &&
    value <= limits[phase]
  );
}

export function readDurations(storage?: Pick<Storage, "getItem">): Durations {
  try {
    const saved = JSON.parse(
      (storage ?? window.localStorage).getItem(settingsKey) ?? "null",
    );
    if (
      saved &&
      validMinutes(saved.work, "work") &&
      validMinutes(saved.short, "short") &&
      validMinutes(saved.long, "long")
    )
      return { work: saved.work, short: saved.short, long: saved.long };
  } catch {
    /* The timer also works when browser storage is unavailable. */
  }
  return defaults;
}

/** A break is reserved between rounds, never after the last minute of work. */
export function calendarMinutes(work: number, settings: Durations = defaults) {
  const breaks = Math.max(0, Math.ceil(work / settings.work) - 1);
  const long = Math.floor(breaks / 4);
  return work + (breaks - long) * settings.short + long * settings.long;
}

export interface Session {
  started: boolean;
  phase: Phase;
  round: number;
  duration: number;
  remaining: number;
  endsAt: number | null;
}

export function freshSession(minutes: Durations): Session {
  const duration = minutes.work * 60_000;
  return {
    started: false,
    phase: "work",
    round: 1,
    duration,
    remaining: duration,
    endsAt: null,
  };
}

// Derive phase boundaries from the clock, including time spent in a background tab.
export function advance(
  session: Session,
  minutes: Durations,
  now: number,
): Session {
  if (session.endsAt === null || now < session.endsAt) return session;
  const cycle = (4 * minutes.work + 3 * minutes.short + minutes.long) * 60_000;
  let boundary =
    session.endsAt + Math.floor((now - session.endsAt) / cycle) * cycle;
  let { phase, round } = session;
  do {
    if (phase === "work") {
      phase = round === 4 ? "long" : "short";
    } else {
      round = (round % 4) + 1;
      phase = "work";
    }
    boundary += minutes[phase] * 60_000;
  } while (boundary <= now);
  const duration = minutes[phase] * 60_000;
  return {
    started: true,
    phase,
    round,
    duration,
    remaining: boundary - now,
    endsAt: boundary,
  };
}

// Find the first work boundary at which this task is strictly over its estimate,
// even if the browser wakes up several rounds later.
export function reviewBoundary(
  session: Session,
  minutes: Durations,
  since: number,
  actualMinutes: number,
  estimate: number,
  now: number,
) {
  if (session.endsAt === null || session.endsAt > now) return null;
  const crossing = since + Math.round((estimate - actualMinutes) * 60_000) + 1;
  if (crossing > now) return null;
  const atCrossing = advance(session, minutes, Math.max(since, crossing - 1));
  const end = atCrossing.endsAt!;
  const workEnd =
    atCrossing.phase === "work" ? end : end + minutes.work * 60_000;
  return workEnd <= now ? workEnd : null;
}
