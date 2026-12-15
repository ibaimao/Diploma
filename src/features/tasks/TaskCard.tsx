import { Check } from "lucide-react";
import { priorityColors } from "./taskModel";
import type { Task } from "./types";

const clock = new Intl.DateTimeFormat("ru-RU", {
  hour: "2-digit",
  minute: "2-digit",
});

export function TaskCard({
  task,
  overdue,
  showIntervals = false,
  onOpen,
  onToggle,
}: {
  task: Task;
  overdue: boolean;
  showIntervals?: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const deadline = task.deadline;
  const exact = deadline?.kind === "datetime" ? new Date(deadline.at) : null;
  return (
    <li
      data-task-id={task.id}
      className={`task-card task-card--${priorityColors[task.priority]}${overdue ? " task-card--overdue" : ""}${task.completed ? " task-card--completed" : ""}`}
    >
      <h3>
        <button
          type="button"
          title={task.title}
          data-guide="task-open"
          className="task-title-button"
          onClick={onOpen}
          aria-label={`Открыть: ${task.title}`}
        >
          {task.title}
        </button>
      </h3>
      {(deadline ||
        (showIntervals &&
          (task.planned_start || task.schedule_blocks.length > 0))) && (
        <div className="task-timing">
          {showIntervals && task.planned_start && (
            <small className="scheduled-interval">{task.planned_start}</small>
          )}
          {showIntervals &&
            task.schedule_blocks.map((block) => (
              <small className="scheduled-interval" key={block.id}>
                {clock.format(new Date(block.starts_at))} –{" "}
                {clock.format(new Date(block.ends_at))}
              </small>
            ))}
          {deadline && (
            <span
              className="task-schedule"
              title={
                exact?.toLocaleString("ru-RU") ??
                `До конца ${deadline.kind === "date" ? deadline.date : ""}`
              }
            >
              {exact
                ? `до ${overdue ? exact.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) + " " : ""}${exact.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`
                : `до ${deadline.kind === "date" ? new Date(`${deadline.date}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : ""}`}
            </span>
          )}
        </div>
      )}
      <span className="sr-only">
        {task.estimated_minutes === null
          ? "Длительность не указана."
          : `Предполагаемая длительность: ${task.estimated_minutes} мин.`}{" "}
        {task.category}
      </span>
      <button
        type="button"
        data-guide="task-check"
        className={`task-checkbox${task.completed ? " task-checkbox--checked" : ""}`}
        aria-label={`Выполнено: ${task.title}`}
        aria-pressed={task.completed}
        onClick={onToggle}
      >
        {task.completed && <Check aria-hidden="true" strokeWidth={2.5} />}
      </button>
    </li>
  );
}
