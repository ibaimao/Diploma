import { useEffect, useRef, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { ManualPlacement, type DropPlacement } from "./ManualPlacement";
import { TaskCard } from "../tasks/TaskCard";
import { localDay, useLocalNow } from "../../shared/time";
import { isOverdue } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import { eventTimeLabel, taskIntervals, type FixedEvent } from "./scheduling";

interface Props {
  day: string;
  tasks: Task[];
  events: FixedEvent[];
  canAdd: boolean;
  onClose: () => void;
  onAdd: () => void;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  onEvent: (event: FixedEvent) => void;
  children: ReactNode;
  drop?: DropPlacement;
}

export function DaySchedule(props: Props) {
  const now = useLocalNow();
  const past = props.day < localDay(now);
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);
  const date = new Date(`${props.day}T12:00`);
  const midnight = new Date(props.day + "T00:00").getTime();
  const tomorrow = new Date(midnight).setHours(24, 0, 0, 0);
  // Use the same rows while placing a task. Include blocks crossing midnight.
  const rows = props.events.map((event) => {
    const time = eventTimeLabel(event);
    return {
      at: event.start ? Date.parse(props.day + "T" + event.start) : Infinity,
      content: (
        <li key={"event-" + event.id}>
          <button
            type="button"
            className="schedule-event"
            onClick={() => props.onEvent(event)}
          >
            <span className="day-entry-title" title={event.title}>
              {event.title}
            </span>
            {time && <span className="task-timing">{time}</span>}
          </button>
        </li>
      ),
    };
  });
  for (const task of props.tasks) {
    const block = taskIntervals(task).find(
      ({ start, end }) => start < tomorrow && end > midnight,
    );
    if (!block && task.planned_date !== props.day) continue;
    rows.push({
      at: task.completed || !block ? Infinity : block.start,
      content: (
        <TaskCard
          key={task.id}
          task={task}
          showIntervals
          overdue={isOverdue(task, now)}
          onToggle={() => props.onToggle(task)}
          onOpen={() => props.onOpen(task)}
        />
      ),
    });
  }
  rows.sort((a, b) => a.at - b.at);
  return (
    <section
      ref={panel}
      data-guide="day"
      data-day={props.day}
      className="day-schedule"
      role="dialog"
      aria-labelledby="schedule-heading"
      onKeyDown={(event) => {
        if (event.key === "Escape") props.onClose();
      }}
    >
      <div className="day-heading">
        <h2 id="schedule-heading">Расписание дня</h2>
        <button
          ref={closeButton}
          className="day-close"
          data-guide="close-day"
          aria-label="Закрыть расписание дня"
          onClick={props.onClose}
        >
          <X />
        </button>
      </div>
      <div className="schedule-date">
        <p>
          {date.toLocaleDateString("ru-RU", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>
        {props.drop && !past && (
          <button
            type="button"
            className="add-untimed"
            onClick={() => props.drop?.onConfirm(null)}
          >
            Добавить без времени
          </button>
        )}
      </div>
      {props.canAdd && !past && (
        <div className="calendar-toolbar">
          <button data-guide="day-add" onClick={props.onAdd}>
            <Plus />
            Добавить задачу
          </button>
        </div>
      )}
      {props.children}
      {props.drop ? (
        <ManualPlacement
          {...props.drop}
          tasks={props.tasks}
          rows={rows}
          now={now}
          panel={panel}
          day={props.day}
          events={props.events}
          onCancel={props.onClose}
        />
      ) : (
        <>
          <ul className="task-list" aria-label="Задачи выбранного дня">
            {rows.map((row) => row.content)}
          </ul>
          {rows.length === 0 && <p>На этот день задач нет</p>}
        </>
      )}
    </section>
  );
}
