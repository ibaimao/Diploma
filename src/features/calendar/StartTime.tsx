import { calendarMinutes, type Durations } from "../timer/pomodoro";
import { localDateTime } from "../../shared/time";
import { earliestStart } from "./scheduling";

export function StartTime({
  day,
  start,
  minutes,
  settings,
  onChange,
  deadline,
  original,
  now,
}: {
  day: string;
  start: string;
  minutes: number;
  settings: Durations;
  onChange: (time: string) => void;
  deadline?: number;
  original?: string;
  now: Date;
}) {
  const duration = calendarMinutes(minutes, settings) * 60_000;
  const latest = (deadline ?? Infinity) - duration;
  const midnight = new Date(day + "T00:00");
  const tomorrow = new Date(midnight).setHours(24, 0, 0, 0);
  // Opening an old task to change its name or notes keeps its recorded time.
  const unchanged =
    !!start && original === day + "T" + start && Date.parse(original) < +now;
  const earliest = unchanged
    ? +midnight
    : Math.max(+midnight, earliestStart(now));
  const tooLate = earliest >= tomorrow;
  const noTime = latest < earliest;
  const min =
    !tooLate && earliest > +midnight
      ? localDateTime(new Date(earliest)).slice(11)
      : undefined;
  const max =
    !noTime && latest < tomorrow
      ? localDateTime(new Date(latest)).slice(11)
      : undefined;
  return (
    <label>
      Время начала
      <input
        name="start"
        type="time"
        disabled={(tooLate || noTime) && !start}
        min={min}
        max={max}
        step="60"
        value={start}
        onChange={(event) => onChange(event.target.value)}
      />
      {tooLate || (start && min && start < min) ? (
        <small role="alert">
          Это время уже прошло. Выберите другую дату или время.
        </small>
      ) : noTime ? (
        <small role="alert">
          Задача не помещается до срока выполнения. Измените дату, длительность
          или срок.
        </small>
      ) : (
        max &&
        start > max && (
          <small role="alert">
            С учётом срока выполнения начните не позже {max}.
          </small>
        )
      )}
    </label>
  );
}
