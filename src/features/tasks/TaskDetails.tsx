import { useEffect, useRef } from "react";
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
        className="task-details"
        role="dialog"
        aria-label="Карточка задачи"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="day-heading">
          <h2>{task.title}</h2>
          <button className="action-pill action-blue" onClick={onEdit}>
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
        {(task.estimated_minutes !== null || elapsed > 0) && (
          <dl className="task-times">
            {task.estimated_minutes !== null && (
              <div>
                <dt>{task.completed ? "Планировалось" : "Запланировано"}</dt>
                <dd>{task.estimated_minutes} мин</dd>
              </div>
            )}
            {elapsed > 0 && (
              <div>
                <dt>Затрачено</dt>
                <dd className={tone}>
                  {seconds === 0
                    ? "Меньше секунды"
                    : `${Math.floor(seconds / 60)} мин${seconds % 60 ? ` ${seconds % 60} с` : ""}`}
                </dd>
              </div>
            )}
          </dl>
        )}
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
            <div key={block.id}>
              <dt>Запланированное время</dt>
              <dd>
                {timestamp(block.starts_at)} – {timestamp(block.ends_at)}
              </dd>
            </div>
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
