import {
  useEffect,
  useRef,
  useState,
  type RefObject,
  type ReactElement,
} from "react";
import { ArrowLeft, Plus } from "lucide-react";
import type { Task } from "../tasks/types";
import { calendarMinutes, type Durations } from "../timer/pomodoro";
import { calendarTaskColor } from "./calendarEntries";
import { manualGaps, type FixedEvent, type Span } from "./scheduling";
import { slotClock, type Slot } from "./smartPlanning";
import "./manualPlacement.css";

export interface DropPlacement {
  task: Task;
  settings: Durations;
  onConfirm: (slot: Slot | null) => void;
  clearError: () => void;
}

const clockEnd = (end: number) =>
  slotClock(end) === "00:00" ? "24:00" : slotClock(end);
const label = (gap: Span) => slotClock(gap.start) + " – " + clockEnd(gap.end);

// The original calendar drag has finished. This preview stays inside the day
// even when the schedule is scrolled. Gap buttons also work by keyboard or tap.
function MovingTask({
  panel,
  task,
}: {
  panel: RefObject<HTMLElement | null>;
  task: Task;
}) {
  const ghost = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = panel.current;
    const chip = ghost.current;
    if (!host || !chip) return;
    const hide = () => {
      chip.hidden = true;
    };
    function follow(event: PointerEvent) {
      if (!host || !chip) return;
      if (
        event.pointerType !== "mouse" ||
        (event.target as Element).closest(
          "button:not(.task-title-button, .schedule-event), input",
        )
      ) {
        hide();
        return;
      }
      chip.hidden = false;
      const box = host.getBoundingClientRect();
      const x = Math.min(
        event.clientX - box.left + 12,
        host.clientWidth - chip.offsetWidth - 4,
      );
      const y = event.clientY - box.top;
      chip.style.left = Math.max(4, x) + "px";
      chip.style.top =
        host.scrollTop +
        (y + chip.offsetHeight + 12 > host.clientHeight
          ? y - chip.offsetHeight - 8
          : y + 10) +
        "px";
    }
    host.addEventListener("pointermove", follow);
    host.addEventListener("pointerleave", hide);
    host.addEventListener("scroll", hide);
    return () => {
      host.removeEventListener("pointermove", follow);
      host.removeEventListener("pointerleave", hide);
      host.removeEventListener("scroll", hide);
    };
  }, [panel]);
  return (
    <span
      hidden
      aria-hidden="true"
      ref={ghost}
      className="moving-task"
      style={{ backgroundColor: calendarTaskColor(task.priority) }}
    >
      {task.title}
    </span>
  );
}

export function ManualPlacement({
  task,
  tasks,
  rows,
  now,
  day,
  events,
  settings,
  panel,
  onConfirm,
  onCancel,
  clearError,
}: DropPlacement & {
  day: string;
  tasks: Task[];
  rows: { at: number; content: ReactElement }[];
  now: Date;
  events: FixedEvent[];
  panel: RefObject<HTMLElement | null>;
  onCancel: () => void;
}) {
  const minutes = calendarMinutes(task.estimated_minutes ?? 0, settings);
  const gaps = manualGaps(task, day, tasks, events, settings, now);
  const empty = !rows.some((row) => Number.isFinite(row.at));
  const [picked, setPicked] = useState<number | null>(null);
  const [start, setStart] = useState("");
  // The left edge of today's first gap advances with the clock.
  const chosen = empty ? gaps[0] : gaps.find((gap) => gap.end === picked);
  const from = Date.parse(day + "T" + start);
  const end = from + minutes * 60_000;
  const valid = chosen && from >= chosen.start && end <= chosen.end;
  const color = calendarTaskColor(task.priority);
  const pinned = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked !== null) pinned.current?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);

  function choose(gap: Span) {
    clearError();
    setPicked(gap.end);
    setStart("");
  }
  function renderGap(gap: Span) {
    if (gap !== chosen)
      return (
        <button
          type="button"
          className="placement-gap"
          aria-label={"Свободно " + label(gap)}
          onClick={() => choose(gap)}
        >
          <span className="gap-hint">
            <Plus size={16} />
            Свободно
          </span>
          <span className="gap-insert" style={{ backgroundColor: color }}>
            {task.title}
          </span>
          <span>{label(gap)}</span>
        </button>
      );
    const min = slotClock(gap.start);
    const max = slotClock(gap.end - minutes * 60_000);
    return (
      <div className="pinned-placement" ref={pinned}>
        <div className="pinned-task" style={{ backgroundColor: color }}>
          <strong className="day-entry-title" title={task.title}>
            {task.title}
          </strong>
          <label>
            Время начала
            <input
              type="time"
              required
              name="start"
              min={min}
              max={max}
              step="60"
              value={start}
              onChange={(e) => {
                clearError();
                setStart(e.target.value);
              }}
            />
          </label>
        </div>
        <div className="placement-bounds">
          <span>
            Начало {min === max ? "в " + min : "с " + min + " до " + max}
          </span>
        </div>
        {start && !valid && (
          <p role="alert">Выберите время в пределах промежутка.</p>
        )}
        <div className="drop-actions">
          {gaps.length > 1 && (
            <button
              type="button"
              className="change-gap"
              aria-label="Выбрать другой промежуток"
              title="Выбрать другой промежуток"
              onClick={() => {
                clearError();
                setStart("");
                setPicked(null);
              }}
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <button
            type="submit"
            className="action-pill action-green"
            disabled={!valid}
          >
            Разместить
          </button>
          <button
            type="button"
            className="action-pill action-blue"
            onClick={onCancel}
          >
            Отменить
          </button>
        </div>
      </div>
    );
  }
  const timeline = [
    ...rows,
    ...(chosen ? [chosen] : gaps).map((gap) => ({
      at: gap.start,
      content: <li key={"gap-" + gap.end}>{renderGap(gap)}</li>,
    })),
  ].sort((a, b) => a.at - b.at);

  return (
    <form
      className="manual-placement"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onConfirm({ day, start: from, end });
      }}
    >
      {!chosen && (
        <>
          <p className="placement-intro">
            {task.title} · {minutes} мин
          </p>
          {gaps.length > 0 ? (
            <>
              <p>Выберите свободный промежуток</p>
              <MovingTask panel={panel} task={task} />
            </>
          ) : (
            <p role="status">
              В пределах этого дня нет подходящих промежутков.
            </p>
          )}
        </>
      )}
      <ul
        className="task-list placement-timeline"
        aria-label="Расписание для размещения"
      >
        {timeline.map((row) => row.content)}
      </ul>
      {!chosen && (
        <div className="drop-actions">
          <button
            type="button"
            className="action-pill action-blue"
            onClick={onCancel}
          >
            Отменить
          </button>
        </div>
      )}
    </form>
  );
}
