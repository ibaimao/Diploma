import { useEffect, useRef, useState } from "react";
import { Draggable } from "@fullcalendar/interaction";
import type { Task } from "../tasks/types";
import { calendarMinutes, type Durations } from "../timer/pomodoro";
import { calendarTaskColor } from "./calendarEntries";
import { manualGaps, type FixedEvent } from "./scheduling";
import { slotClock } from "./smartPlanning";
import { StartTime } from "./StartTime";

export function UnplacedTasks({
  tasks,
  onOpen,
}: {
  tasks: Task[];
  onOpen: (task: Task) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const previousCount = useRef(tasks.length);
  useEffect(() => {
    const list = grid.current;
    if (list && tasks.length > previousCount.current)
      list.scrollTop = list.scrollHeight;
    previousCount.current = tasks.length;
  }, [tasks.length]);

  useEffect(() => {
    const draggable = new Draggable(grid.current!, {
      itemSelector: ".unplaced-task",
      longPressDelay: 400,
      // Only the planner can commit the task, after checking the chosen time.
      eventData: { create: false },
    });
    return () => draggable.destroy();
  }, []);

  return (
    <section className="unscheduled" aria-labelledby="unplaced-heading">
      <h2 id="unplaced-heading">Неразмещенные задачи</h2>
      <div className="unplaced-grid" ref={grid}>
        {tasks.map((task) => (
          <button
            type="button"
            className="unplaced-task"
            key={task.id}
            data-task-id={task.id}
            title={task.title}
            style={{ backgroundColor: calendarTaskColor(task.priority) }}
            onClick={() => onOpen(task)}
          >
            {task.title}
          </button>
        ))}
      </div>
    </section>
  );
}

export function DropTimeForm({
  task,
  day,
  tasks,
  events,
  settings,
  onConfirm,
  onCancel,
}: {
  task: Task;
  day: string;
  tasks: Task[];
  events: FixedEvent[];
  settings: Durations;
  onConfirm: (start: string) => void;
  onCancel: () => void;
}) {
  const [start, setStart] = useState("");
  const gaps = manualGaps(task, day, tasks, events, settings);
  const minutes = task.estimated_minutes ?? 0;
  return (
    <form
      className="drop-time"
      onSubmit={(event) => {
        event.preventDefault();
        if (start) onConfirm(start);
      }}
    >
      <strong>{task.title}</strong>
      <p>
        Свободные промежутки · нужно {calendarMinutes(minutes, settings)} мин
      </p>
      {gaps.length ? (
        <div className="free-gaps">
          {gaps.map((gap) => {
            const from = slotClock(gap.start);
            const until = slotClock(gap.end);
            return (
              <button
                key={gap.start}
                type="button"
                aria-pressed={from === start}
                onClick={() => setStart(from)}
              >
                {from} – {until === "00:00" ? "24:00" : until}
              </button>
            );
          })}
        </div>
      ) : (
        <p role="status">В пределах этого дня нет подходящих промежутков.</p>
      )}
      <StartTime
        required
        day={day}
        start={start}
        onChange={setStart}
        minutes={minutes}
        settings={settings}
      />
      <div className="drop-actions">
        <button className="action-pill action-green" disabled={!start}>
          Разместить
        </button>
        <button
          className="action-pill action-blue"
          type="button"
          onClick={onCancel}
        >
          Отменить
        </button>
      </div>
    </form>
  );
}
