import { useEffect, useRef, useState, type RefObject } from "react";
import { Plus } from "lucide-react";
import type { Task } from "../tasks/types";
import { calendarMinutes, type Durations } from "../timer/pomodoro";
import { calendarTaskColor } from "./calendarEntries";
import {
  eventTimeLabel,
  manualGaps,
  taskIntervals,
  type FixedEvent,
  type Span,
} from "./scheduling";
import { slotClock, type Slot } from "./smartPlanning";
import "./manualPlacement.css";

export interface DropPlacement {
  task: Task;
  tasks: Task[];
  settings: Durations;
  onConfirm: (slot: Slot | null) => void;
  clearError: () => void;
}

type Row = {
  key: string;
  at: number;
  title: string;
  time: string;
  color: string;
  completed?: boolean;
};

const clockEnd = (end: number) =>
  slotClock(end) === "00:00" ? "24:00" : slotClock(end);
const label = (gap: Span) => slotClock(gap.start) + " – " + clockEnd(gap.end);

function scheduleRows(day: string, tasks: Task[], events: FixedEvent[]) {
  const midnight = new Date(day + "T00:00");
  const tomorrow = new Date(midnight).setHours(24, 0, 0, 0);
  const rows: Row[] = [];
  for (const task of tasks) {
    const spans = taskIntervals(task);
    const base = {
      title: task.title,
      color: calendarTaskColor(task.priority),
      completed: task.completed,
    };
    if (!spans.length && task.planned_date === day)
      rows.push({ ...base, key: task.id, at: Infinity, time: "" });
    for (const span of spans) {
      if (span.end <= +midnight || span.start >= tomorrow) continue;
      const start = Math.max(span.start, +midnight);
      rows.push({
        ...base,
        key: task.id + "-" + span.start,
        at: task.completed ? Infinity : start,
        time:
          task.planned_start ??
          label({ start, end: Math.min(tomorrow, span.end) }),
      });
    }
  }
  for (const event of events)
    rows.push({
      key: "event-" + event.id,
      title: event.title,
      color: "#dbd3e8",
      at:
        event.start && event.end
          ? Date.parse(day + "T" + event.start)
          : Infinity,
      time: eventTimeLabel(event),
    });
  return rows;
}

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
        (event.target as Element).closest("button, input")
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
  day,
  events,
  settings,
  panel,
  onConfirm,
  onCancel,
  clearError,
}: DropPlacement & {
  day: string;
  events: FixedEvent[];
  panel: RefObject<HTMLElement | null>;
  onCancel: () => void;
}) {
  const minutes = calendarMinutes(task.estimated_minutes ?? 0, settings);
  const gaps = manualGaps(task, day, tasks, events, settings);
  const rows = scheduleRows(day, tasks, events);
  const empty = !rows.some((row) => Number.isFinite(row.at));
  const [picked, setPicked] = useState<number | null>(null);
  const [start, setStart] = useState("");
  const chosen = empty ? gaps[0] : gaps.find((gap) => gap.start === picked);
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
    setPicked(gap.start);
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
          <strong>{task.title}</strong>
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
          {valid && <span>Окончание в {clockEnd(end)}</span>}
        </div>
        {start && !valid && (
          <p role="alert">Выберите время в пределах промежутка.</p>
        )}
        <div className="drop-actions">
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
    ...rows.map((row) => ({
      ...row,
      content: (
        <div
          className={
            "placement-entry" + (row.completed ? " calendar-completed" : "")
          }
          style={{ backgroundColor: row.color }}
        >
          <span>{row.title}</span>
          {row.time && <span>{row.time}</span>}
        </div>
      ),
    })),
    ...gaps.map((gap) => ({
      at: gap.start,
      key: "gap-" + gap.start,
      content: renderGap(gap),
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
      <ul className="placement-timeline" aria-label="Расписание для размещения">
        {timeline.map((row) => (
          <li key={row.key}>{row.content}</li>
        ))}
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
