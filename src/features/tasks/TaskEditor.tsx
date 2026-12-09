import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { Task, TaskDeadline, TaskInput, TaskPriority } from "./types";
import {
  textCharacters,
  titleLimit,
  validateInput,
  priorityLabels,
  noteLimit,
  categoryLimit,
} from "./taskModel";
import { exactDeadline } from "./taskDates";
import { localDay, localDateTime } from "../../shared/time";

export type PlanningMode = "manual" | "assisted";
interface EditorProps {
  task?: Task;
  onReschedule?: (input: TaskInput, mode: PlanningMode) => boolean;
  planning?: boolean;

  day: string;
  onSave: (input: TaskInput, mode: PlanningMode) => boolean;
  onDelete?: () => boolean;
  onClose: () => void;
}
export function QuickTaskEditor(props: Omit<EditorProps, "task" | "onDelete">) {
  return <TaskEditor {...props} mode="quick" />;
}
/** Shared extended editor for both task and calendar sections. */
export function AdvancedTaskEditor(props: EditorProps) {
  return <TaskEditor {...props} mode="advanced" />;
}
function TaskEditor({
  task,
  onReschedule,
  planning,

  day,
  mode,
  onSave,
  onDelete,
  onClose,
}: EditorProps & { mode: "quick" | "advanced" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [planningMode, setPlanningMode] = useState<"manual" | "assisted">(
    "manual",
  );
  const [error, setError] = useState("");
  const [title, setTitle] = useState(task?.title ?? "");
  const titleLength = textCharacters(title).length;
  const [withNote, setWithNote] = useState(Boolean(task?.note));
  const [note, setNote] = useState(task?.note ?? "");
  const [category, setCategory] = useState(task?.category ?? "");
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "none",
  );
  const [deleting, setDeleting] = useState(false);
  const [withDuration, setWithDuration] = useState(
    task?.estimated_minutes != null,
  );
  const [withDeadline, setWithDeadline] = useState(task?.deadline != null);
  const [withTime, setWithTime] = useState(task?.deadline?.kind === "datetime");
  const exact =
    task?.deadline?.kind === "datetime"
      ? localDateTime(new Date(task.deadline.at))
      : null;
  const deadlineDay =
    task?.deadline?.kind === "date" ? task.deadline.date : exact?.slice(0, 10);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>('[name="title"]')?.focus();
    return () => {
      previous?.focus();
    };
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      let duration: number | null = null;
      if (withDuration) {
        const hours = Number(fields.get("hours"));
        const minutes = Number(fields.get("minutes"));
        if (
          !Number.isSafeInteger(hours) ||
          hours < 0 ||
          !Number.isInteger(minutes) ||
          minutes < 0 ||
          minutes > 59
        )
          throw new Error("Введите неотрицательные часы и минуты от 0 до 59.");
        duration = hours * 60 + minutes;
      }
      const plannedDate =
        mode === "quick"
          ? localDay(new Date())
          : planning
            ? day
            : String(fields.get("planned_date"));
      let deadline: TaskDeadline | null = null;
      if (withDeadline) {
        const date =
          mode === "quick" ? plannedDate : String(fields.get("deadline_date"));
        deadline =
          mode === "quick" || withTime
            ? exactDeadline(date, String(fields.get("deadline_time")))
            : { kind: "date", date };
      }
      const input = validateInput(
        {
          title: String(fields.get("title")),
          category: String(fields.get("category")),
          planned_date: plannedDate || null,
          note: withNote ? note : undefined,
          estimated_minutes: duration,
          deadline,
          priority,
        },
        task?.title,
      );
      const action = (
        (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
      )?.value;
      const method =
        action === "manual" || action === "assisted" ? action : planningMode;
      if (
        method === "assisted" &&
        (planning || action === "assisted") &&
        !duration
      ) {
        setWithDuration(true);
        throw new Error(
          "Для подбора времени укажите предполагаемую длительность.",
        );
      }
      if (
        action && onReschedule
          ? onReschedule(input, method)
          : onSave(input, method)
      ) {
        onClose();
      } else
        setError(
          "Не удалось сохранить. Проверьте доступ к хранилищу и повторите попытку.",
        );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Проверьте поля.");
    }
  }
  return (
    <dialog
      ref={dialog}
      className="task-dialog"
      aria-labelledby="task-editor-title"
      onCancel={onClose}
    >
      <button
        type="button"
        className="editor-close"
        aria-label="Закрыть форму"
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </button>
      <form onSubmit={submit}>
        <h2 id="task-editor-title">
          {deleting
            ? "Удалить задачу?"
            : task
              ? "Редактировать задачу"
              : "Новая задача"}
        </h2>
        {deleting ? (
          <>
            <p>«{task?.title}» будет удалена.</p>
            <div className="editor-actions">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setDeleting(false);
                }}
              >
                Вернуться к задаче
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onDelete?.()) onClose();
                  else setError("Удаление не сохранено. Повторите попытку.");
                }}
              >
                Удалить навсегда
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              Название задачи
              <input
                name="title"
                required
                autoFocus
                defaultValue={title}
                onInput={(event) => {
                  const field = event.currentTarget;
                  const characters = textCharacters(field.value);
                  // Allow an existing overlong title to be shortened incrementally.
                  if (
                    characters.length > titleLimit &&
                    titleLength <= titleLimit
                  ) {
                    field.value = characters.slice(0, titleLimit).join("");
                  }
                  setTitle(field.value);
                }}
                aria-describedby="task-title-count"
              />
            </label>
            <small id="task-title-count" className="title-count">
              {titleLength} / {titleLimit}
            </small>
            <label className="editor-toggle">
              <input
                type="checkbox"
                role="switch"
                checked={withNote}
                onChange={(e) => setWithNote(e.target.checked)}
              />
              Добавить заметку
            </label>
            {withNote && (
              <label>
                Заметка
                <textarea
                  name="note"
                  rows={3}
                  value={note}
                  aria-describedby="note-count"
                  onChange={(e) =>
                    setNote(
                      textCharacters(e.target.value)
                        .slice(0, noteLimit)
                        .join(""),
                    )
                  }
                />
              </label>
            )}
            {withNote && (
              <small id="note-count" className="title-count">
                {textCharacters(note).length} / {noteLimit}
              </small>
            )}
            <label>
              Категория (необязательно)
              <input
                name="category"
                aria-describedby="category-count"
                value={category}
                onChange={(e) =>
                  setCategory(
                    textCharacters(e.target.value)
                      .slice(0, categoryLimit)
                      .join(""),
                  )
                }
              />
            </label>
            <small id="category-count" className="title-count">
              {textCharacters(category).length} / {categoryLimit}
            </small>
            <fieldset className="priority-picker">
              <legend>Приоритет</legend>
              {(["low", "medium", "high"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={priorityLabels[value]}
                  aria-pressed={priority === value}
                  onClick={() =>
                    setPriority(priority === value ? "none" : value)
                  }
                >
                  <span
                    className={`priority-dot priority-${value}`}
                    aria-hidden="true"
                  >
                    {priority === value ? "✓" : ""}
                  </span>
                  {priorityLabels[value]}
                </button>
              ))}
            </fieldset>
            {mode === "advanced" && !planning && (
              <label>
                Дата выполнения
                <input
                  name="planned_date"
                  type="date"
                  defaultValue={task ? (task.planned_date ?? "") : day}
                />
              </label>
            )}
            <label className="editor-toggle">
              <input
                type="checkbox"
                role="switch"
                aria-label="Добавить время выполнения"
                checked={withDuration}
                onChange={(event) => setWithDuration(event.target.checked)}
              />
              Добавить время выполнения
            </label>
            {withDuration && (
              <fieldset>
                <legend>Предполагаемая длительность</legend>
                <div className="duration-fields">
                  <label>
                    Часы
                    <input
                      name="hours"
                      type="number"
                      min="0"
                      step="1"
                      required
                      defaultValue={Math.floor(
                        (task?.estimated_minutes ?? 0) / 60,
                      )}
                    />
                  </label>
                  <label>
                    Минуты
                    <input
                      name="minutes"
                      type="number"
                      min="0"
                      max="59"
                      step="1"
                      required
                      defaultValue={(task?.estimated_minutes ?? 0) % 60}
                    />
                  </label>
                </div>
              </fieldset>
            )}
            <label className="editor-toggle">
              <input
                type="checkbox"
                role="switch"
                aria-label={
                  mode === "quick"
                    ? "Выполнить до определённого времени"
                    : "Добавить срок выполнения"
                }
                checked={withDeadline}
                onChange={(event) => setWithDeadline(event.target.checked)}
              />
              {mode === "quick"
                ? "Выполнить до определённого времени"
                : "Добавить срок выполнения"}
            </label>
            {withDeadline && (
              <fieldset>
                <legend>Срок выполнения</legend>
                {mode === "advanced" && (
                  <>
                    <label>
                      Дата срока выполнения
                      <input
                        name="deadline_date"
                        type="date"
                        required
                        defaultValue={deadlineDay ?? ""}
                      />
                    </label>
                    <label className="editor-toggle">
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label="Указать точное время"
                        checked={withTime}
                        onChange={(event) => setWithTime(event.target.checked)}
                      />
                      Указать точное время
                    </label>
                  </>
                )}
                {(mode === "quick" || withTime) && (
                  <label>
                    Время срока выполнения
                    <input
                      name="deadline_time"
                      type="time"
                      required
                      step="60"
                      defaultValue={exact?.slice(11, 16) ?? ""}
                    />
                  </label>
                )}
              </fieldset>
            )}
            {planning && (
              <fieldset className="planning-method">
                <legend>Способ планирования</legend>
                <label>
                  <input
                    type="radio"
                    name="planning_mode"
                    checked={planningMode === "manual"}
                    onChange={() => setPlanningMode("manual")}
                  />
                  Разместить вручную
                </label>
                <label>
                  <input
                    type="radio"
                    name="planning_mode"
                    checked={planningMode === "assisted"}
                    onChange={() => setPlanningMode("assisted")}
                  />
                  Помочь подобрать время
                </label>
              </fieldset>
            )}
            <div className="editor-actions">
              {task && onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setDeleting(true);
                  }}
                >
                  Удалить
                </button>
              )}
              <button
                className="editor-save action-pill action-green"
                type="submit"
              >
                Сохранить
              </button>
            </div>
            {task && onReschedule && (
              <fieldset>
                <legend>Изменить расписание</legend>
                <div className="editor-actions">
                  <button type="submit" value="manual">
                    Изменить дату выполнения вручную
                  </button>
                  <button type="submit" value="assisted">
                    Помочь подобрать время
                  </button>
                </div>
              </fieldset>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </dialog>
  );
}
