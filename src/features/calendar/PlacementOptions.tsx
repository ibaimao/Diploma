import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  RotateCcw,
  X,
} from "lucide-react";
import type { Task } from "../tasks/types";
import { createTaskRepository } from "../tasks/taskStorage";
import { readDurations } from "../timer/pomodoro";
import { usePlannerStorage } from "../../shared/plannerStorage";
import { localDay, useLocalNow } from "../../shared/time";
import {
  loadEvents,
  occursOn,
  suggestSlot,
  eventTimeLabel,
  taskIntervals,
  type FixedEvent,
} from "./scheduling";
import {
  isSlotAvailable,
  slotClock,
  slotPage,
  type Slot,
} from "./smartPlanning";
import "./placement.css";

type PlannerStorage = ReturnType<typeof usePlannerStorage>;

function readSchedule(storage: PlannerStorage) {
  return {
    tasks: createTaskRepository(storage).load(),
    events: loadEvents(storage),
    settings: readDurations(storage),
    checkedAt: new Date(),
  };
}

export function findOptions(
  storage: PlannerStorage,
  task: Task,
  day: string | null,
  history: Slot[][] = [],
) {
  const schedule = readSchedule(storage);
  const slots = suggestSlot(
    task,
    day,
    schedule.tasks,
    schedule.events,
    schedule.checkedAt,
    schedule.settings,
  );
  return { task, day, schedule, ...slotPage(slots, history) };
}

function agenda(
  slot: Slot,
  draft: Task,
  tasks: Task[],
  events: FixedEvent[],
  now: Date,
) {
  const today = slot.day === localDay(now);
  const midnight = new Date(slot.day + "T00:00");
  const tomorrow = new Date(midnight);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const rows = [
    {
      id: draft.id,
      title: draft.title,
      time: slotClock(slot.start) + " – " + slotClock(slot.end),
      at: slot.start,
      proposed: true,
    },
  ];
  for (const task of tasks) {
    if (task.id === draft.id) continue;
    const spans = taskIntervals(task);
    for (const span of spans.filter(
      (span) => span.end > +midnight && span.start < +tomorrow,
    )) {
      if (today && !task.planned_start && span.end <= +now) continue;
      const time =
        task.planned_start ??
        slotClock(span.start) + " – " + slotClock(span.end);
      rows.push({
        id: task.id + span.start,
        title: task.title,
        time,
        at: span.start,
        proposed: false,
      });
    }
    if (!spans.length && task.planned_date === slot.day)
      rows.push({
        id: task.id,
        title: task.title,
        time: "",
        at: Infinity,
        proposed: false,
      });
  }
  for (const event of events.filter((event) => occursOn(event, slot.day))) {
    if (today && event.end && Date.parse(slot.day + "T" + event.end) <= +now)
      continue;
    const clock = event.start || event.end;
    rows.push({
      id: "event-" + event.id,
      title: event.title,
      time: eventTimeLabel(event),
      at: clock ? Date.parse(slot.day + "T" + clock) : Infinity,
      proposed: false,
    });
  }
  return rows.sort((a, b) => a.at - b.at);
}

export type Options = ReturnType<typeof findOptions>;

export function PlacementOptions({
  options,
  onClose,
  onPlace,
}: {
  options: Options;
  onClose: () => void;
  onPlace: (task: Task, slot: Slot) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const storage = usePlannerStorage();
  const [schedule, setSchedule] = useState(options.schedule);
  const [history, setHistory] = useState([options.cards]);
  const [index, setIndex] = useState(0);
  const [last, setLast] = useState(options.last);
  const [error, setError] = useState("");
  const clock = useLocalNow();
  const now = clock < schedule.checkedAt ? schedule.checkedAt : clock;
  const page = history[index];
  // Keep the original date order even if a card expires on a saved page.
  const dates = [...new Set(page.map((slot) => slot.day))].sort();
  const cards = page.filter((slot) =>
    isSlotAvailable(
      slot,
      options.task,
      schedule.tasks,
      schedule.events,
      now,
      schedule.settings,
    ),
  );

  const refresh = useCallback(() => {
    try {
      setSchedule(readSchedule(storage));
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, [storage]);

  useEffect(() => {
    dialog.current?.showModal();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  function navigate(target: number) {
    try {
      setError("");
      if (target < history.length) {
        setSchedule(readSchedule(storage));
        setIndex(target);
      } else {
        const next = findOptions(storage, options.task, options.day, history);
        setSchedule(next.schedule);
        setLast(next.last);
        if (!next.cards.length) return;
        setHistory([...history, next.cards]);
        setIndex(history.length);
      }
      if (dialog.current) dialog.current.scrollTop = 0;
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <dialog
      ref={dialog}
      data-guide="options"
      className="placement-options"
      data-count={cards.length}
      aria-labelledby="options-title"
      onCancel={onClose}
    >
      <header>
        <div className="options-history">
          {index > 0 && (
            <button
              type="button"
              aria-label="Предыдущие варианты"
              onClick={() => navigate(index - 1)}
            >
              <ArrowLeft aria-hidden="true" />
            </button>
          )}
          {index < history.length - 1 && (
            <button
              className="options-forward"
              type="button"
              aria-label="Следующие варианты"
              onClick={() => navigate(index + 1)}
            >
              <ArrowRight aria-hidden="true" />
            </button>
          )}
        </div>
        <h2 id="options-title">Варианты размещения</h2>
        <button
          className="options-close"
          onClick={onClose}
          aria-label="Закрыть варианты размещения"
        >
          <X />
        </button>
      </header>
      <div data-guide="choices" className="option-cards">
        {cards.map((slot) => (
          <article
            key={slot.start}
            className="option-card"
            data-day={slot.day}
            data-date-rank={dates.indexOf(slot.day)}
          >
            <h3>
              <CalendarDays aria-hidden="true" />
              {new Date(slot.day + "T12:00").toLocaleDateString("ru-RU", {
                weekday: "short",
                day: "numeric",
                month: "long",
                ...(slot.day.slice(0, 4) !== localDay(now).slice(0, 4) && {
                  year: "numeric",
                }),
              })}
            </h3>
            <div className="option-body">
              <ul>
                {agenda(
                  slot,
                  options.task,
                  schedule.tasks,
                  schedule.events,
                  now,
                ).map((row) => (
                  <li
                    key={row.id}
                    className={
                      row.proposed
                        ? "proposed priority-" + options.task.priority
                        : undefined
                    }
                  >
                    <span title={row.title}>{row.title}</span>
                    {row.time && <small>{row.time}</small>}
                  </li>
                ))}
              </ul>
              <button
                data-guide="place"
                className="option-place"
                onClick={() => {
                  try {
                    onPlace(options.task, slot);
                  } catch (cause) {
                    refresh();
                    setError((cause as Error).message);
                  }
                }}
              >
                Разместить
              </button>
            </div>
          </article>
        ))}
      </div>
      {!cards.length && (
        <p role="status" className="options-empty">
          Эти варианты больше недоступны
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button
          data-guide="more"
          disabled={last}
          onClick={() => navigate(history.length)}
        >
          <RotateCcw size={18} aria-hidden="true" />
          Подобрать другое время
        </button>
        {last && cards.length > 0 && index === history.length - 1 && (
          <p role="status">Это все подходящие варианты</p>
        )}
      </footer>
    </dialog>
  );
}
