import { usePlannerStorage } from "../../shared/plannerStorage";
import { useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import ruLocale from "@fullcalendar/core/locales/ru";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { calendarEntries } from "./calendarEntries";
import { DaySchedule } from "./DaySchedule";
import { DropTimeForm, UnplacedTasks } from "./UnplacedTasks";
import { AdvancedTaskEditor } from "../tasks/TaskEditor";
import { createTask, sortForSchedule } from "../tasks/taskModel";
import type { Task, TaskInput } from "../tasks/types";
import type { useTasks } from "../tasks/useTasks";
import { localDay, localDateTime } from "../../shared/time";
import {
  assertEventFree,
  EVENTS_KEY,
  loadEvents,
  placeTask,
  occursOn,
  saveEvents,
} from "./scheduling";
import type { FixedEvent } from "./scheduling";
import { createTaskRepository } from "../tasks/taskStorage";
import { EventEditor } from "./EventEditor";

import { readDurations } from "../timer/pomodoro";
import { StartTime } from "./StartTime";
import type { Slot } from "./smartPlanning";

export interface Placement {
  id: string;
  draft?: TaskInput;
  chooseDay?: boolean;
}

export function CalendarPanel({
  store,
  onOpen,
  onToggle,
  placement,
  setPlacement,
  onPlace,
  reveal,
  onReveal,
}: {
  reveal: { id: string; day: string } | null;
  onReveal: (placed: { id: string; day: string }) => void;
  onPlace: (task: Task, slot: Slot, editing: boolean) => void;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  placement: Placement | null;
  setPlacement: (next: Placement | null) => void;
  store: ReturnType<typeof useTasks>;
}) {
  const storage = usePlannerStorage();
  const calendar = useRef<FullCalendar>(null);
  const [mode, setMode] = useState<"dayGridWeek" | "dayGridMonth">(
    "dayGridWeek",
  );
  const [dayOpen, setDayOpen] = useState(false);
  const [dropId, setDropId] = useState<string | null>(null);
  const [dropError, setDropError] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const [selectedDay, setSelectedDay] = useState(localDay(new Date()));
  const [title, setTitle] = useState("");
  const [currentPeriod, setCurrentPeriod] = useState(true);
  const [adding, setAdding] = useState(false);
  const [eventEditor, setEventEditor] = useState<FixedEvent | "new" | null>(
    null,
  );
  const pendingId = placement?.id;
  useEffect(() => {
    if (placement?.chooseDay) {
      setDayOpen(false);
      setNotice("");
    }
  }, [placement]);
  const [notice, setNotice] = useState("");
  const [events, setEvents] = useState<FixedEvent[]>([]);
  const [eventsReady, setEventsReady] = useState(false);
  const [eventError, setEventError] = useState("");
  const savedPending = store.tasks.find((task) => task.id === pendingId);
  const pending =
    savedPending && placement?.draft
      ? { ...savedPending, ...placement.draft }
      : savedPending;
  const [manualStart, setManualStart] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  useEffect(() => {
    if (!reveal) return;
    setSelectedDay(reveal.day);
    setDayOpen(false);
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
    setDayOpen(false);
    requestAnimationFrame(() => {
      const link = frame.current?.querySelector<HTMLElement>(
        `[data-date="${selectedDay}"] [data-navlink]`,
      );
      (link ?? frame.current)?.focus({ preventScroll: true });
    });
  }
  function view(next: typeof mode) {
    setDayOpen(false);
    setMode(next);
    calendar.current?.getApi().changeView(next, selectedDay);
  }
  function changePeriod(direction: number) {
    const api = calendar.current!.getApi();
    if (direction < 0) api.prev();
    else api.next();
    setSelectedDay(localDay(api.getDate()));
  }
  function place(id: string, day: string, time: string | null) {
    const ok = store.change((current) => {
      const tasks =
        placement?.id === id && placement.draft
          ? current.map((item) =>
              item.id === id ? { ...item, ...placement.draft } : item,
            )
          : current;
      return placeTask(
        tasks,
        id,
        day,
        time,
        loadEvents(storage),
        readDurations(storage),
      );
    });
    if (ok) {
      if (placement?.id === id) onReveal({ id, day });
      setPlacement(null);
      setNotice("");
    }
    return ok;
  }
  function openDay(date: Date) {
    const day = localDay(date);
    setSelectedDay(day);
    setManualStart("");
    setDropId(null);
    setDropError("");
    setDayOpen(true);
  }
  function commitDrop(task: Task, day: string, time: string | null) {
    try {
      store.changeOrThrow((current) => {
        const latest = current.find((item) => item.id === task.id);
        if (
          !latest ||
          latest.planned_date !== null ||
          latest.estimated_minutes !== task.estimated_minutes
        )
          throw new Error("Задача изменилась. Выберите её в календаре заново.");
        return placeTask(
          current,
          task.id,
          day,
          time,
          loadEvents(storage),
          readDurations(storage),
        );
      });
      setDropId(null);
      setDropError("");
    } catch (error) {
      setDropError((error as Error).message);
    }
  }
  const feedback = (choosingTime: boolean) => (
    <>
      {pending && (
        <div className="placement-banner" role="status">
          {choosingTime ? "Выберите время начала" : "Выберите день"} для задачи
          «{pending.title}»
          <button
            onClick={() => {
              setPlacement(null);
              setNotice("");
            }}
          >
            Отменить размещение
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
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
              onClick={() => setAdding(true)}
            >
              <Plus />
              Добавить задачу
            </button>
            <button
              disabled={!store.ready || !eventsReady}
              onClick={() => setEventEditor("new")}
            >
              <Plus />
              Добавить событие
            </button>
          </div>
          {feedback(false)}
          <div className="calendar-dates">
            <button
              aria-label="Предыдущий период"
              onClick={() => changePeriod(-1)}
            >
              <ChevronLeft />
            </button>
            <h2>{title}</h2>
            <button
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
            <UnplacedTasks tasks={unplaced} onOpen={onOpen} />
          )}
          <FullCalendar
            ref={calendar}
            plugins={[dayGridPlugin, interactionPlugin]}
            locale={ruLocale}
            firstDay={1}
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
            droppable={store.ready && eventsReady && !pending && !dayOpen}
            dropAccept=".unplaced-task"
            drop={({ date, draggedEl }) => {
              const task = unplaced.find(
                (item) => item.id === draggedEl.dataset.taskId,
              );
              if (!task) return;
              openDay(date);
              if (task.estimated_minutes) setDropId(task.id);
              else commitDrop(task, localDay(date), null);
            }}
            navLinks
            navLinkDayClick={openDay}
            eventClick={({ event }) => {
              if (pending && event.start) {
                openDay(event.start);
                return;
              }
              const task = store.tasks.find(
                (item) => item.id === event.extendedProps.taskId,
              );
              if (task) onOpen(task);
              else
                setEventEditor(
                  events.find(
                    (item) => item.id === event.extendedProps.fixedId,
                  ) ?? null,
                );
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
                pending ||
                !place(
                  task.id,
                  localDay(info.event.start),
                  localDateTime(new Date(block.starts_at)).slice(11, 16),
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
              tasks={sortedTasks.filter(
                (task) => task.planned_date === selectedDay,
              )}
              events={events.filter((event) => occursOn(event, selectedDay))}
              canAdd={store.ready && eventsReady && !pending && !dropped}
              onAdd={() => setAdding(true)}
              onClose={closeDay}
              onOpen={onOpen}
              onToggle={onToggle}
              onEvent={setEventEditor}
            >
              {feedback(true)}
              {dropError && <p role="alert">{dropError}</p>}
              {dropped && (
                <DropTimeForm
                  task={dropped}
                  day={selectedDay}
                  tasks={store.tasks}
                  events={events}
                  settings={readDurations(storage)}
                  onConfirm={(time) => commitDrop(dropped, selectedDay, time)}
                  onCancel={closeDay}
                />
              )}
              {pending && (
                <>
                  <form
                    className="time-placement"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const time = String(
                        new FormData(event.currentTarget).get("start"),
                      );
                      place(pending.id, selectedDay, time || null);
                    }}
                  >
                    <StartTime
                      day={selectedDay}
                      start={manualStart}
                      onChange={setManualStart}
                      minutes={pending.estimated_minutes ?? 0}
                      settings={readDurations(storage)}
                    />
                    <button>Разместить</button>
                  </form>
                  <FullCalendar
                    key={selectedDay}
                    plugins={[timeGridPlugin, interactionPlugin]}
                    locale={ruLocale}
                    initialDate={selectedDay}
                    initialView="timeGridDay"
                    headerToolbar={false}
                    dayHeaders={false}
                    height="auto"
                    allDayText="Без времени"
                    events={(range, done) =>
                      done(calendarEntries(sortedTasks, events, range, true))
                    }
                    editable={false}
                    eventStartEditable={false}
                    eventDurationEditable={false}
                    dateClick={({ date, allDay }) => {
                      if (!allDay)
                        place(
                          pending.id,
                          selectedDay,
                          localDateTime(date).slice(11, 16),
                        );
                    }}
                    eventClick={() =>
                      setNotice("Это место занято. Выберите другое время.")
                    }
                  />
                </>
              )}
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
            setPlacement(null);
            setNotice("");
            return true;
          }}
        />
      )}
      {eventEditor !== null && (
        <EventEditor
          event={eventEditor === "new" ? undefined : eventEditor}
          day={selectedDay}
          onClose={() => setEventEditor(null)}
          onSave={(event) => {
            const others = loadEvents(storage).filter(
              (item) => item.id !== event.id,
            );
            assertEventFree(
              event,
              createTaskRepository(storage).load(),
              others,
            );
            saveEvents(storage, [...others, event]);
            reloadEvents();
          }}
          onDelete={() => {
            saveEvents(
              storage,
              loadEvents(storage).filter(
                (event) => event.id !== (eventEditor as FixedEvent).id,
              ),
            );
            reloadEvents();
          }}
        />
      )}
    </section>
  );
}
