import { Fragment, useEffect, useRef } from "react";
import { localDay, localDateTime } from "../../shared/time";
import { X } from "lucide-react";
import { priorityLabels } from "./taskModel";
import type { Task } from "./types";

const date = (day: string) =>
  new Date(`${day}T12:00`).toLocaleDateString("ru-RU");
const timestamp = (at: string) =>
  new Date(at).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });

function blockTime(at: string, day: string | null) {
  const instant = new Date(at);
  return localDay(instant) === day
    ? localDateTime(instant).slice(11)
    : timestamp(at);
}

export function TaskDetails({
  task,
  onClose,
  onEdit,
  onStart,
  onToggle,
  error,
}: {
  task: Task;
  onClose: () => void;
  onEdit: () => void;
  onStart: () => void;
  onToggle: () => void;
  error: string;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => previous?.focus({ preventScroll: true });
  }, []);
  const elapsed = Math.round(task.actual_minutes * 60_000);
  const estimate = (task.estimated_minutes ?? 0) * 60_000;
  const tone = !estimate
    ? undefined
    : elapsed <= estimate
      ? "elapsed-within"
      : elapsed * 5 <= estimate * 6
        ? "elapsed-over"
        : "elapsed-late";
  const seconds = Math.floor(elapsed / 1000);
  const deadline = task.deadline;
  return (
    <div className="task-details-overlay">
      <section
        data-guide="details"
        data-task-id={task.id}
        className="task-details"
        role="dialog"
        aria-label="Карточка задачи"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="task-details-body">
          <div className="day-heading">
            <h2>{task.title}</h2>
            <button
              data-guide="edit"
              className="action-pill action-blue"
              onClick={onEdit}
            >
              Редактировать
            </button>
            <button
              ref={close}
              className="day-close"
              aria-label="Закрыть карточку"
              onClick={onClose}
            >
              <X />
            </button>
          </div>
          <dl>
            <dt>Статус</dt>
            <dd>{task.completed ? "Выполнена" : "В работе"}</dd>
            {task.planned_date && (
              <>
                <dt>Дата выполнения</dt>
                <dd>{date(task.planned_date)}</dd>
              </>
            )}
            {deadline && (
              <>
                <dt>Срок выполнения</dt>
                <dd>
                  {deadline.kind === "date"
                    ? date(deadline.date)
                    : timestamp(deadline.at)}
                </dd>
              </>
            )}
            {task.planned_start && (
              <>
                <dt>Время начала</dt>
                <dd>{task.planned_start}</dd>
              </>
            )}
            {task.schedule_blocks.map((block) => (
              <Fragment key={block.id}>
                <dt>Время начала</dt>
                <dd>{blockTime(block.starts_at, task.planned_date)}</dd>
                <dt>Время окончания</dt>
                <dd>{blockTime(block.ends_at, task.planned_date)}</dd>
              </Fragment>
            ))}
            {task.priority !== "none" && (
              <>
                <dt>Приоритет</dt>
                <dd>{priorityLabels[task.priority]}</dd>
              </>
            )}
            {task.category && (
              <>
                <dt>Категория</dt>
                <dd>{task.category}</dd>
              </>
            )}
            {task.estimated_minutes !== null && (
              <>
                <dt>{task.completed ? "Планировалось" : "Запланировано"}</dt>
                <dd>{task.estimated_minutes} мин</dd>
              </>
            )}
            {elapsed > 0 && (
              <>
                <dt>Затрачено</dt>
                <dd className={tone}>
                  {seconds === 0
                    ? "Меньше секунды"
                    : `${Math.floor(seconds / 60)} мин${seconds % 60 ? ` ${seconds % 60} с` : ""}`}
                </dd>
              </>
            )}
            {task.completed_on && (
              <>
                <dt>Отмечена выполненной</dt>
                <dd>{date(task.completed_on)}</dd>
              </>
            )}
            {task.note && (
              <>
                <dt>Заметка</dt>
                <dd className="task-note">{task.note}</dd>
              </>
            )}
          </dl>
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="editor-actions task-details-actions">
          {!task.completed && (
            <button className="action-pill action-yellow" onClick={onStart}>
              Начать работу
            </button>
          )}
          <button
            className={`action-pill ${task.completed ? "action-blue" : "action-green"}`}
            onClick={onToggle}
          >
            {task.completed ? "Вернуть в работу" : "Выполнить задачу"}
          </button>
        </div>
      </section>
    </div>
  );
}
