import { useEffect, useRef, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { TaskCard } from "../tasks/TaskCard";
import { isOverdue } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import { eventTimeLabel, type FixedEvent } from "./scheduling";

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
}

export function DaySchedule(props: Props) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);
  const date = new Date(`${props.day}T12:00`);
  return (
    <section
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
          aria-label="Закрыть расписание дня"
          onClick={props.onClose}
        >
          <X />
        </button>
      </div>
      <p className="schedule-date">
        {date.toLocaleDateString("ru-RU", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      </p>
      {props.canAdd && (
        <div className="calendar-toolbar">
          <button onClick={props.onAdd}>
            <Plus />
            Добавить задачу
          </button>
        </div>
      )}
      {props.children}
      <ul className="task-list" aria-label="Задачи выбранного дня">
        {props.tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            showIntervals
            overdue={isOverdue(task, new Date())}
            onToggle={() => props.onToggle(task)}
            onOpen={() => props.onOpen(task)}
          />
        ))}
      </ul>
      {props.tasks.length === 0 && <p>На этот день задач нет</p>}
      {props.events.map((event) => (
        <button
          className="schedule-event"
          key={event.id}
          onClick={() => props.onEvent(event)}
        >
          {[eventTimeLabel(event), event.title].filter(Boolean).join(" · ")}
        </button>
      ))}
    </section>
  );
}
