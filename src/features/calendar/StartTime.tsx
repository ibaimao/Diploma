import { calendarMinutes, type Durations } from "../timer/pomodoro";
import { localDateTime } from "../../shared/time";
export function StartTime({
  day,
  start,
  minutes,
  settings,
  onChange,
  required = false,
}: {
  day: string;
  start: string;
  minutes: number;
  settings: Durations;
  onChange: (time: string) => void;
  required?: boolean;
}) {
  const from = Date.parse(day + "T" + start);
  const end = new Date(from + calendarMinutes(minutes, settings) * 60_000);
  const preview =
    minutes > 0 && Number.isFinite(+end) ? localDateTime(end) : "";
  return (
    <label>
      Время начала
      <input
        name="start"
        type="time"
        required={required}
        step="60"
        value={start}
        onChange={(event) => onChange(event.target.value)}
      />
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
