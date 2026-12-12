import { calendarMinutes, type Durations } from "../timer/pomodoro";
import { localDateTime } from "../../shared/time";
export function StartTime({
  day,
  start,
  minutes,
  settings,
  onChange,
  deadline,
  showPreview,
}: {
  day: string;
  start: string;
  minutes: number;
  settings: Durations;
  onChange: (time: string) => void;
  deadline?: number;
  showPreview: boolean;
}) {
  const from = Date.parse(day + "T" + start);
  const duration = calendarMinutes(minutes, settings) * 60_000;
  const end = new Date(from + duration);
  const preview =
    showPreview && minutes > 0 && Number.isFinite(+end)
      ? localDateTime(end)
      : "";
  const latest = (deadline ?? Infinity) - duration;
  const midnight = new Date(day + "T00:00");
  const noTime = latest < +midnight;
  const max =
    !noTime && latest < midnight.setHours(24, 0, 0, 0)
      ? localDateTime(new Date(latest)).slice(11)
      : undefined;
  return (
    <label>
      Время начала
      <input
        name="start"
        type="time"
        disabled={noTime && !start}
        max={max}
        step="60"
        value={start}
        onChange={(event) => onChange(event.target.value)}
      />
      {noTime ? (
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
      {preview && (
        <small>
          {start} – {preview.slice(11)}
          {preview.slice(0, 10) !== day &&
            " · " + end.toLocaleDateString("ru-RU")}
        </small>
      )}
    </label>
  );
}
