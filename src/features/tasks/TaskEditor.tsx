import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { Task, TaskDeadline, TaskInput, TaskPriority } from "./types";
import {
  textCharacters,
  titleLimit,
  validateInput,
  createTask,
  priorityLabels,
  noteLimit,
  categoryLimit,
} from "./taskModel";
import { exactDeadline } from "./taskDates";
import { localDay, localDateTime, useLocalNow } from "../../shared/time";

import { usePlannerStorage } from "../../shared/plannerStorage";
import {
  PlacementOptions,
  findOptions,
  type Options,
} from "../calendar/PlacementOptions";
import {
  planningLimits,
  slotClock,
  type Slot,
} from "../calendar/smartPlanning";
import { StartTime } from "../calendar/StartTime";
import { readDurations } from "../timer/pomodoro";

function LimitedTextField({
  name,
  label,
  value,
  onChange,
  limit,
}: {
  name: "title" | "category" | "note";
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit: number;
}) {
  const [overLimit, setOverLimit] = useState(false);
  const hintId = `task-${name}-limit`;
  const props = {
    name,
    defaultValue: value,
    "aria-describedby": overLimit ? hintId : undefined,
    onInput(event: FormEvent<HTMLInputElement | HTMLTextAreaElement>) {
      const field = event.currentTarget;
      const characters = textCharacters(field.value);
      const tooLong = characters.length > limit;
      setOverLimit(tooLong);
      if (tooLong) {
        // Older titles may exceed the limit. Allow shortening them incrementally.
        const oldLength = name === "title" ? textCharacters(value).length : 0;
        if (oldLength <= limit)
          field.value = characters.slice(0, limit).join("");
        else if (characters.length > oldLength) field.value = value;
      }
      onChange(field.value);
    },
  };
  return (
    <>
      <label>
        {label}
        {name === "note" ? (
          <textarea {...props} rows={3} />
        ) : (
          <input
            {...props}
            required={name === "title"}
            autoFocus={name === "title"}
          />
        )}
      </label>
      {overLimit && (
        <small id={hintId} className="field-limit" role="status">
          Максимальная длина — {limit} символов.
        </small>
      )}
    </>
  );
}

export type PlanningMode = "manual" | "assisted";
interface EditorProps {
  task?: Task;
  onReschedule?: (input: TaskInput, mode: PlanningMode) => boolean;
  planning?: boolean;
  fixedDay?: boolean;
  onPlace?: (draft: Task, slot: Slot, editing: boolean) => void;

  day: string;
  onSave: (input: TaskInput, mode: PlanningMode, start: string) => boolean;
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
  fixedDay,
  onPlace,

  day,
  mode,
  onSave,
  onDelete,
  onClose,
}: EditorProps & { mode: "quick" | "advanced" }) {
  const storage = usePlannerStorage();
  const settings = readDurations(storage);
  const [options, setOptions] = useState<Options | null>(null);
  const now = useLocalNow();
  const today = localDay(now);
  const originalStart =
    task?.planned_start ??
    (task?.schedule_blocks[0]
      ? slotClock(Date.parse(task.schedule_blocks[0].starts_at))
      : "");
  const [start, setStart] = useState(originalStart);
  const [plannedDay, setPlannedDay] = useState(
    task ? (task.planned_date ?? "") : day,
  );
  const [estimate, setEstimate] = useState(task?.estimated_minutes ?? 0);
  const dialog = useRef<HTMLDialogElement>(null);
  const [planningMode, setPlanningMode] = useState<"manual" | "assisted">(
    "manual",
  );
  const [error, setError] = useState("");
  const [title, setTitle] = useState(task?.title ?? "");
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
  const [dueDate, setDueDate] = useState(deadlineDay ?? "");
  const [dueClock, setDueClock] = useState(exact?.slice(11, 16) ?? "");
  const dueDay = mode === "quick" ? day : dueDate;
  const dueTime = mode === "quick" || withTime;
  const due =
    !withDeadline || !dueDay || (dueTime && !dueClock)
      ? undefined
      : dueTime
        ? Date.parse(dueDay + "T" + dueClock)
        : new Date(dueDay + "T00:00").setHours(24, 0, 0, 0);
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
          : fixedDay
            ? day
            : planning
              ? ""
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
      const action = (
        (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
      )?.value;
      const method =
        action === "manual" || action === "assisted" ? action : planningMode;
      if (method === "assisted" && !duration) {
        setWithDuration(true);
        throw new Error(
          "Для подбора времени укажите предполагаемую длительность.",
        );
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
      if (method === "assisted" && onPlace) {
        const draft = task ? { ...task, ...input } : createTask(input);
        const onlyDay = fixedDay ? plannedDate : null;
        const page = findOptions(storage, draft, onlyDay);
        if (!page.cards.length) {
          const horizon =
            !onlyDay && !draft.deadline
              ? ` Поиск охватывал ближайшие ${planningLimits.horizonDays} дней.`
              : "";
          throw new Error(
            "Не удалось найти подходящее свободное время." + horizon,
          );
        }
        setError("");
        setOptions(page);
        return;
      }
      if (start && !input.planned_date && !planning)
        throw new Error("Выберите дату для указанного времени начала.");
      if (
        action && onReschedule
          ? onReschedule(input, method)
          : onSave(input, method, start)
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
  const editor = (
    <dialog
      data-choosing={Boolean(options)}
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
                className="action-pill action-yellow"
                type="button"
                onClick={() => {
                  setError("");
                  setDeleting(false);
                }}
              >
                Вернуться к задаче
              </button>
              <button
                className="action-pill action-red"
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
            <LimitedTextField
              name="title"
              label="Название задачи"
              value={title}
              onChange={setTitle}
              limit={titleLimit}
            />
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
              <LimitedTextField
                name="note"
                label="Заметка"
                value={note}
                onChange={setNote}
                limit={noteLimit}
              />
            )}
            <LimitedTextField
              name="category"
              label="Категория (необязательно)"
              value={category}
              onChange={setCategory}
              limit={categoryLimit}
            />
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
                    <span>✓</span>
                  </span>
                  {priorityLabels[value]}
                </button>
              ))}
            </fieldset>
            {mode === "advanced" && !planning && !fixedDay && (
              <label>
                Дата выполнения
                <input
                  onChange={(e) => {
                    setPlannedDay(e.target.value);
                    if (!e.target.value) setStart("");
                  }}
                  min={
                    plannedDay === task?.planned_date && plannedDay < today
                      ? undefined
                      : today
                  }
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
                onChange={(event) => {
                  setWithDuration(event.target.checked);
                  setEstimate(task?.estimated_minutes ?? 0);
                }}
              />
              Добавить время выполнения
            </label>
            {withDuration && (
              <fieldset>
                <legend>Предполагаемая длительность</legend>
                <div
                  className="duration-fields"
                  onChange={(event) => {
                    const data = new FormData(
                      event.currentTarget.closest("form")!,
                    );
                    setEstimate(
                      Number(data.get("hours")) * 60 +
                        Number(data.get("minutes")),
                    );
                  }}
                >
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
                        defaultValue={dueDate}
                        onChange={(event) => setDueDate(event.target.value)}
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
                      defaultValue={dueClock}
                      onChange={(event) => setDueClock(event.target.value)}
                    />
                  </label>
                )}
              </fieldset>
            )}
            {fixedDay && onPlace && (
              <label className="editor-toggle">
                <input
                  type="checkbox"
                  role="switch"
                  checked={planningMode === "assisted"}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setPlanningMode(enabled ? "assisted" : "manual");
                    setError("");
                    if (!enabled) return;
                    if (!withDuration || !estimate) {
                      setWithDuration(true);
                      setError(
                        "Для подбора времени укажите предполагаемую длительность.",
                      );
                    } else if (title.trim()) {
                      const button =
                        event.currentTarget.form!.querySelector<HTMLButtonElement>(
                          '[value="assisted"]',
                        )!;
                      event.currentTarget.form!.requestSubmit(button);
                    }
                  }}
                />
                Подобрать время
              </label>
            )}
            {(!planning || fixedDay) && planningMode === "manual" && (
              <StartTime
                day={fixedDay ? day : plannedDay}
                start={start}
                onChange={setStart}
                minutes={withDuration ? estimate : 0}
                settings={settings}
                deadline={due}
                now={now}
                original={
                  task?.planned_date
                    ? task.planned_date + "T" + originalStart
                    : undefined
                }
              />
            )}
            {planning && !fixedDay && (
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
                  className="action-pill action-red"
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
            {fixedDay && (
              <button
                hidden
                type="submit"
                value="assisted"
                tabIndex={-1}
                aria-hidden="true"
              />
            )}
            {task && !planning && onReschedule && (
              <fieldset>
                <legend>Изменить расписание</legend>
                <div className="editor-actions reschedule-actions">
                  <button
                    className="action-pill action-blue"
                    type="submit"
                    value="manual"
                    formNoValidate
                  >
                    Изменить дату выполнения вручную
                  </button>
                  <button
                    className="action-pill action-blue"
                    type="submit"
                    value="assisted"
                    formNoValidate
                  >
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
  return (
    <>
      {editor}
      {options && onPlace && (
        <PlacementOptions
          options={options}
          onClose={() => setOptions(null)}
          onPlace={(draft, slot) => {
            onPlace(draft, slot, !!task);
            onClose();
          }}
        />
      )}
    </>
  );
}
