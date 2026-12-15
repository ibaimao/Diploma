import { useResumedPage } from "../tutorial/context";
import { usePlannerStorage } from "../../shared/plannerStorage";
import { useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import ruLocale from "@fullcalendar/core/locales/ru";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { calendarEntries } from "./calendarEntries";
import { DaySchedule } from "./DaySchedule";
import { UnplacedTasks } from "./UnplacedTasks";
import { AdvancedTaskEditor } from "../tasks/TaskEditor";
import { createTask, sortForSchedule } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import type { useTasks } from "../tasks/useTasks";
import { localDay, localDateTime } from "../../shared/time";
import {
  assertEventFree,
  EVENTS_KEY,
  loadEvents,
  removeEvent,
  placeTask,
  restorePlacement,
  confirmManualSlot,
  occursOn,
  saveEvents,
} from "./scheduling";
import type { FixedEvent } from "./scheduling";
import { createTaskRepository } from "../tasks/taskStorage";
import { EventEditor } from "./EventEditor";

import { readDurations } from "../timer/pomodoro";
import type { Slot } from "./smartPlanning";

export function CalendarPanel({
  store,
  onOpen,
  onToggle,
  onPlace,
  reveal,
  onReveal,
}: {
  reveal: { id: string; day: string | null } | null;
  onReveal: (placed: { id: string; day: string }) => void;
  onPlace: (task: Task, slot: Slot, editing: boolean) => void;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  store: ReturnType<typeof useTasks>;
}) {
  const storage = usePlannerStorage();
  const resume = useResumedPage();
  const calendar = useRef<FullCalendar>(null);
  const [mode, setMode] = useState<"dayGridWeek" | "dayGridMonth">(
    "dayGridWeek",
  );
  const [dayOpen, setDayOpen] = useState(
    !!resume?.step.startsWith("day-") && resume.step !== "day-open",
  );
  const [dropId, setDropId] = useState<string | null>(null);
  const [dropError, setDropError] = useState("");
  const dropAlert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (dropError) dropAlert.current?.focus();
  }, [dropError]);
  const frame = useRef<HTMLDivElement>(null);
  const [selectedDay, setSelectedDay] = useState(
    resume?.day ?? localDay(new Date()),
  );
  const [title, setTitle] = useState("");
  const [currentPeriod, setCurrentPeriod] = useState(true);
  const [adding, setAdding] = useState(
    !!resume?.draft &&
      !resume.step.startsWith("event-") &&
      resume.step !== "first-update",
  );
  const [eventEditor, setEventEditor] = useState<
    { event: FixedEvent; day: string } | "new" | null
  >(resume?.draft && resume.step.startsWith("event-") ? "new" : null);
  const [events, setEvents] = useState<FixedEvent[]>([]);
  const [eventsReady, setEventsReady] = useState(false);
  const [eventError, setEventError] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  useEffect(() => {
    if (!reveal) return;
    setDayOpen(false);
    setDropError("");
    setDropId(null);
    setHighlight(null);
    if (!reveal.day) {
      const focus = requestAnimationFrame(() => {
        const chips =
          frame.current?.querySelectorAll<HTMLButtonElement>(".unplaced-task");
        const chip = Array.from(chips ?? []).find(
          (item) => item.dataset.taskId === reveal.id,
        );
        chip?.focus();
        chip?.scrollIntoView?.({ block: "nearest" });
      });
      return () => cancelAnimationFrame(focus);
    }
    setSelectedDay(reveal.day);
    setMode("dayGridWeek");
    calendar.current?.getApi().changeView("dayGridWeek", reveal.day);
    setHighlight(reveal.id);
    const focusFrame = requestAnimationFrame(() =>
      frame.current
        ?.querySelector(".placed-task")
        ?.scrollIntoView?.({ block: "nearest", inline: "nearest" }),
    );
    const timeout = window.setTimeout(() => setHighlight(null), 10000);
    return () => {
      cancelAnimationFrame(focusFrame);
      clearTimeout(timeout);
    };
  }, [reveal]);
  function reloadEvents() {
    try {
      setEvents(loadEvents(storage));
      setEventsReady(true);
      setEventError("");
    } catch (e) {
      setEventsReady(false);
      setEventError((e as Error).message);
    }
  }
  useEffect(() => {
    reloadEvents();
    const sync = (e: StorageEvent) => {
      if (e.key === storage.key(EVENTS_KEY) || e.key === null) reloadEvents();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storage]);
  const sortedTasks = sortForSchedule(store.tasks);
  const unplaced = store.tasks.filter((task) => task.planned_date === null);
  const dropped = unplaced.find((task) => task.id === dropId);
  function closeDay() {
    setDropError("");
    setDropId(null);
    setDayOpen(false);
    requestAnimationFrame(() => {
      const link = frame.current?.querySelector<HTMLElement>(
        `[data-date="${selectedDay}"] [data-navlink]`,
      );
      (link ?? frame.current)?.focus({ preventScroll: true });
    });
  }
  function view(next: typeof mode) {
    setDropError("");
    setDayOpen(false);
    setMode(next);
    calendar.current?.getApi().changeView(next, selectedDay);
  }
  function changePeriod(direction: number) {
    setDropError("");
    const api = calendar.current!.getApi();
    if (direction < 0) api.prev();
    else api.next();
    setSelectedDay(localDay(api.getDate()));
  }
  function restore(task: Task) {
    const day = task.previous_placement?.planned_date;
    if (
      day &&
      store.change((current) =>
        restorePlacement(current, task.id, loadEvents(storage)),
      )
    )
      onReveal({ id: task.id, day });
  }
  function openDay(date: Date) {
    const day = localDay(date);
    setSelectedDay(day);
    setDropId(null);
    setDropError("");
    setDayOpen(true);
  }
  function commitDrop(task: Task, day: string, slot: Slot | null) {
    try {
      store.changeOrThrow((current) => {
        const latest = current.find((item) => item.id === task.id);
        if (
          !latest ||
          latest.planned_date !== null ||
          latest.estimated_minutes !== task.estimated_minutes
        )
          throw new Error("Задача изменилась. Выберите её в календаре заново.");
        const events = loadEvents(storage);
        const settings = readDurations(storage);
        return slot
          ? confirmManualSlot(current, latest, slot, events, settings)
          : placeTask(current, task.id, day, null, events, settings);
      });
      setDropId(null);
      setDropError("");
    } catch (error) {
      store.reload();
      reloadEvents();
      setDropError((error as Error).message);
    }
  }
  const feedback = (
    <>
      {dropError && (
        <p ref={dropAlert} tabIndex={-1} role="alert">
          {dropError}
        </p>
      )}
      {store.error && (
        <p role="alert">
          {store.error} <button onClick={store.reload}>Повторить</button>
        </p>
      )}
      {eventError && (
        <p role="alert">
          {eventError} <button onClick={reloadEvents}>Повторить</button>
        </p>
      )}
    </>
  );
  return (
    <section className="tasks-content calendar-content" aria-label="Календарь">
      <header className="tasks-header">
        <h1>
          <span>Календарь</span>
        </h1>
        <div className="calendar-modes" role="group" aria-label="Вид календаря">
          <button
            aria-pressed={mode === "dayGridWeek"}
            onClick={() => view("dayGridWeek")}
          >
            Неделя
          </button>
          <button
            aria-pressed={mode === "dayGridMonth"}
            onClick={() => view("dayGridMonth")}
          >
            Месяц
          </button>
        </div>
      </header>
      <div className="paper-frame calendar-frame" ref={frame} tabIndex={-1}>
        {/* Include the outer paper in FullCalendar's auto-scroll during a drag. */}
        <div className="tasks-paper calendar-paper fc-scroller" inert={dayOpen}>
          <div className="calendar-toolbar">
            <button
              disabled={!store.ready || !eventsReady}
              data-guide="add-task"
              onClick={() => setAdding(true)}
            >
              <Plus />
              Добавить задачу
            </button>
            <button
              disabled={!store.ready || !eventsReady}
              data-guide="add-event"
              onClick={() => setEventEditor("new")}
            >
              <Plus />
              Добавить событие
            </button>
          </div>
          {!dayOpen && feedback}
          <div
            data-guide="period"
            data-calendar={selectedDay}
            className="calendar-dates"
          >
            <button
              aria-label="Предыдущий период"
              onClick={() => changePeriod(-1)}
            >
              <ChevronLeft />
            </button>
            <h2>{title}</h2>
            <button
              data-guide="next-week"
              aria-label="Следующий период"
              onClick={() => changePeriod(1)}
            >
              <ChevronRight />
            </button>
            {!currentPeriod && (
              <button
                className="go-today"
                onClick={() => {
                  const today = localDay(new Date());
                  setSelectedDay(today);
                  calendar.current?.getApi().gotoDate(today);
                }}
              >
                Сегодня
              </button>
            )}
          </div>
          {unplaced.length > 0 && (
            <UnplacedTasks
              tasks={unplaced}
              onOpen={onOpen}
              onRestore={restore}
            />
          )}
          <FullCalendar
            ref={calendar}
            plugins={[dayGridPlugin, interactionPlugin]}
            locale={ruLocale}
            firstDay={1}
            initialDate={resume?.day}
            initialView="dayGridWeek"
            headerToolbar={false}
            height="auto"
            fixedWeekCount={false}
            dayHeaderContent={({ date, view }) =>
              date
                .toLocaleDateString("ru-RU", { weekday: "short" })
                .toUpperCase() +
              (view.type === "dayGridWeek" ? ` ${date.getDate()}` : "")
            }
            views={{
              dayGridWeek: {
                titleFormat: {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                },
              },
              dayGridMonth: { titleFormat: { month: "long", year: "numeric" } },
            }}
            displayEventTime={false}
            eventDisplay="block"
            eventDidMount={({ el, event }) => {
              if (event.extendedProps.taskId)
                el.dataset.taskId = event.extendedProps.taskId;
            }}
            eventClassNames={({ event }) =>
              event.extendedProps.taskId === highlight ? ["placed-task"] : []
            }
            eventOrder="order"
            eventOrderStrict
            events={(range, done) =>
              done(calendarEntries(sortedTasks, events, range))
            }
            datesSet={({ view }) => {
              setTitle(view.title);
              const now = new Date();
              setCurrentPeriod(
                view.currentStart <= now && now < view.currentEnd,
              );
            }}
            dateClick={(info) => openDay(info.date)}
            droppable={store.ready && eventsReady && !dayOpen}
            dropAccept=".unplaced-task"
            eventAllow={(drop) => localDay(drop.start) >= localDay(new Date())}
            drop={({ date, draggedEl }) => {
              const task = unplaced.find(
                (item) => item.id === draggedEl.dataset.taskId,
              );
              if (!task) return;
              if (localDay(date) < localDay(new Date())) {
                setDropError(
                  "Этот день уже прошёл. Перетащите задачу на сегодня или на будущую дату.",
                );
                return;
              }
              openDay(date);
              if (task.estimated_minutes) setDropId(task.id);
              else commitDrop(task, localDay(date), null);
            }}
            navLinks
            navLinkDayClick={openDay}
            eventClick={({ event }) => {
              const task = store.tasks.find(
                (item) => item.id === event.extendedProps.taskId,
              );
              if (task) onOpen(task);
              else {
                const fixed = events.find(
                  (item) => item.id === event.extendedProps.fixedId,
                );
                if (fixed)
                  setEventEditor({
                    event: fixed,
                    day: event.extendedProps.occurrenceDay,
                  });
              }
            }}
            eventDrop={(info) => {
              const task = store.tasks.find(
                (item) => item.id === info.event.extendedProps.taskId,
              );
              const block = task?.schedule_blocks[0];
              if (
                !task ||
                !block ||
                !info.event.start ||
                !eventsReady ||
                !store.change((current) =>
                  placeTask(
                    current,
                    task.id,
                    localDay(info.event.start!),
                    localDateTime(new Date(block.starts_at)).slice(11, 16),
                    loadEvents(storage),
                    readDurations(storage),
                  ),
                )
              ) {
                info.revert();
              }
            }}
          />
        </div>
        {dayOpen && (
          <div className="day-overlay">
            <DaySchedule
              day={selectedDay}
              tasks={sortedTasks}
              events={events.filter((event) => occursOn(event, selectedDay))}
              canAdd={store.ready && eventsReady && !dropped}
              onAdd={() => setAdding(true)}
              onClose={closeDay}
              onOpen={onOpen}
              onToggle={onToggle}
              onEvent={(event) => setEventEditor({ event, day: selectedDay })}
              drop={
                dropped && {
                  task: dropped,
                  settings: readDurations(storage),
                  clearError: () => setDropError(""),
                  onConfirm: (slot) => commitDrop(dropped, selectedDay, slot),
                }
              }
            >
              {feedback}
            </DaySchedule>
          </div>
        )}
      </div>
      {adding && (
        <AdvancedTaskEditor
          planning
          fixedDay={dayOpen}
          onPlace={onPlace}
          day={selectedDay}
          onClose={() => setAdding(false)}
          onSave={(input, _mode, start) => {
            const task = createTask({
              ...input,
              planned_date: dayOpen ? selectedDay : null,
            });
            store.changeOrThrow((current) => {
              const next = [...current, task];
              return dayOpen
                ? placeTask(
                    next,
                    task.id,
                    selectedDay,
                    start || null,
                    loadEvents(storage),
                    readDurations(storage),
                  )
                : next;
            });
            return true;
          }}
        />
      )}
      {eventEditor !== null && (
        <EventEditor
          event={eventEditor === "new" ? undefined : eventEditor.event}
          day={eventEditor === "new" ? selectedDay : eventEditor.day}
          onClose={() => setEventEditor(null)}
          onSave={(event) => {
            const others = loadEvents(storage).filter(
              (item) => item.id !== event.id,
            );
            assertEventFree(
              event,
              createTaskRepository(storage).load(),
              others,
              eventEditor === "new" ? undefined : eventEditor.event.title,
            );
            saveEvents(storage, [...others, event]);
            reloadEvents();
          }}
          onDelete={(scope) => {
            if (eventEditor === "new") return;
            saveEvents(
              storage,
              removeEvent(
                loadEvents(storage),
                eventEditor.event.id,
                eventEditor.day,
                scope,
              ),
            );
            reloadEvents();
          }}
        />
      )}
    </section>
  );
}
