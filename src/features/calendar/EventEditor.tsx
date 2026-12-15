import { KeepInPlan, useResumedPage } from "../tutorial/context";
import { LimitedTextField } from "../../shared/ui/LimitedTextField";
import { titleLimit } from "../../shared/textLimits";
import { useEffect, useRef, useState } from "react";
import type { FixedEvent } from "./scheduling";

type DeleteScope = "one" | "all";

function ConfirmEventDeletion({
  event,
  day,
  onDelete,
  onCancel,
}: {
  event: FixedEvent;
  day: string;
  onDelete: (scope: DeleteScope) => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const recurring = event.weekly || event.yearly;
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close?.();
  }, []);
  function remove(scope: DeleteScope) {
    try {
      onDelete(scope);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <dialog
      className="task-dialog event-confirm"
      ref={dialog}
      aria-labelledby="delete-event-title"
      onCancel={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <h2 id="delete-event-title">Удалить событие?</h2>
      <p>
        <span className="event-name" title={event.title}>
          {event.title}
        </span>
        {new Date(day + "T12:00").toLocaleDateString("ru-RU")}
      </p>
      <div
        className={
          recurring ? "editor-actions series-actions" : "editor-actions"
        }
      >
        {recurring && (
          <>
            <button
              type="button"
              className="action-pill action-yellow"
              onClick={() => remove("one")}
            >
              Удалить только это событие
            </button>
            <button
              type="button"
              className="action-pill action-red"
              onClick={() => remove("all")}
            >
              Удалить все повторения
            </button>
          </>
        )}
        <button
          type="button"
          className="action-pill action-blue"
          autoFocus
          onClick={onCancel}
        >
          Отмена
        </button>
        {!recurring && (
          <button
            type="button"
            className="action-pill action-red"
            onClick={() => remove("one")}
          >
            Удалить
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}

export function EventEditor({
  event,
  day,
  onSave,
  onDelete,
  onClose,
}: {
  event?: FixedEvent;
  day: string;
  onSave: (event: FixedEvent) => void;
  onDelete: (scope: DeleteScope) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const draft = useResumedPage()?.draft;
  const [confirming, setConfirming] = useState(false);
  const [repeat, setRepeat] = useState(
    draft?.repeat ?? (event?.weekly ? "weekly" : event?.yearly ? "yearly" : ""),
  );
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    dialog.current?.showModal();
    return () => previous?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="task-dialog"
      onCancel={onClose}
      data-guide="event-form"
      aria-label="Фиксированное событие"
    >
      <button
        className="editor-close"
        aria-label="Закрыть форму"
        onClick={onClose}
      >
        ×
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          try {
            onSave({
              id: event?.id ?? crypto.randomUUID(),
              title: String(data.get("title")),
              date: String(data.get("date")),
              start: String(data.get("start")),
              end: String(data.get("end")),
              weekly: repeat === "weekly",
              yearly: repeat === "yearly",
              excludedDates: repeat ? event?.excludedDates : undefined,
            });
            onClose();
          } catch (cause) {
            setError((cause as Error).message);
          }
        }}
      >
        <h2>{event ? "Редактировать событие" : "Новое событие"}</h2>
        <LimitedTextField
          name="title"
          label="Название"
          value={draft?.title ?? event?.title ?? ""}
          limit={titleLimit}
        />
        <label>
          Дата
          <input
            name="date"
            type="date"
            required
            defaultValue={draft?.date ?? event?.date ?? day}
          />
        </label>
        <label>
          Начало
          <input
            name="start"
            type="time"
            defaultValue={draft?.start ?? event?.start}
          />
        </label>
        <label>
          Окончание
          <input
            name="end"
            type="time"
            defaultValue={draft?.end ?? event?.end}
          />
        </label>
        <label className="editor-toggle">
          <input
            type="checkbox"
            name="weekly"
            checked={repeat === "weekly"}
            onChange={(e) => setRepeat(e.target.checked ? "weekly" : "")}
          />
          Повторять еженедельно
        </label>
        <label className="editor-toggle">
          <input
            type="checkbox"
            name="yearly"
            checked={repeat === "yearly"}
            onChange={(e) => setRepeat(e.target.checked ? "yearly" : "")}
          />
          Повторять ежегодно
        </label>
        {(event?.weekly || event?.yearly) && (
          <p>Изменения применятся ко всей серии.</p>
        )}
        {!event && <KeepInPlan />}
        <div className="editor-actions">
          {event && (
            <button
              type="button"
              className="action-pill action-red"
              onClick={() => setConfirming(true)}
            >
              Удалить событие
            </button>
          )}
          <button data-guide="save-event" className="action-pill action-green">
            Сохранить
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
      {event && confirming && (
        <ConfirmEventDeletion
          event={event}
          day={day}
          onCancel={() => setConfirming(false)}
          onDelete={(scope) => {
            onDelete(scope);
            onClose();
          }}
        />
      )}
    </dialog>
  );
}
