import { useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import ruLocale from "@fullcalendar/core/locales/ru";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { calendarEntries } from "./calendarEntries";
import { DaySchedule } from "./DaySchedule";
import { AdvancedTaskEditor, type PlanningMode } from "../tasks/TaskEditor";
import { createTask, toggleTask, sortByDeadline } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import type { useTasks } from "../tasks/useTasks";
import { localDay, localDateTime } from "../../shared/time";
import {
  suggestSlot,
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

export interface Placement {
  id: string;
  mode: PlanningMode;
  chooseDay?: boolean;
}

export function CalendarPanel({
  store,
  onOpen,
  placement,
  setPlacement,
}: {
  onOpen: (task: Task) => void;
  placement: Placement | null;
  setPlacement: (next: Placement | null) => void;
  store: ReturnType<typeof useTasks>;
}) {
  const calendar = useRef<FullCalendar>(null);
  const [mode, setMode] = useState<"dayGridWeek" | "dayGridMonth">(
    "dayGridWeek",
  );
  const [dayOpen, setDayOpen] = useState(false);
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
  const pending = store.tasks.find((task) => task.id === pendingId);
  const assisted = placement?.mode === "assisted";
  const slot =
    pending && dayOpen && assisted
      ? suggestSlot(pending, selectedDay, store.tasks, events, new Date())
      : null;
  function reloadEvents() {
    try {
      setEvents(loadEvents(window.localStorage));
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
      if (e.key === EVENTS_KEY || e.key === null) reloadEvents();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const sortedTasks = sortByDeadline(store.tasks);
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
    const ok = store.change((current) =>
      placeTask(current, id, day, time, loadEvents(window.localStorage)),
    );
    if (ok) {
      setPlacement(null);
      setNotice("");
    }
    return ok;
  }
  function openDay(date: Date) {
    const day = localDay(date);
    setSelectedDay(day);
    if (
      pending &&
      pending.estimated_minutes === null &&
      !place(pending.id, day, null)
    )
      return;
    setDayOpen(true);
  }
  const feedback = (choosingTime: boolean) => (
    <>
      {pending && (
        <div className="placement-banner" role="status">
          {choosingTime
            ? assisted
              ? "Подбор времени"
              : "Выберите время начала"
            : "Выберите день"}{" "}
          для задачи «{pending.title}»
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
        <div className="tasks-paper calendar-paper" inert={dayOpen}>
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
          {store.tasks.some(
            (task) => task.planned_date === null && task.id !== pendingId,
          ) && (
            <div className="unscheduled">
              <h2>Незапланированные задачи</h2>
              {store.tasks
                .filter(
                  (task) => task.planned_date === null && task.id !== pendingId,
                )
                .map((task) => (
                  <button key={task.id} onClick={() => onOpen(task)}>
                    {task.title}
                  </button>
                ))}
            </div>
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
              canAdd={store.ready && eventsReady && !pending}
              onAdd={() => setAdding(true)}
              onClose={closeDay}
              onOpen={onOpen}
              onToggle={(task) =>
                store.change((current) => toggleTask(current, task.id))
              }
              onEvent={setEventEditor}
            >
              {feedback(true)}
              {pending && assisted && (
                <div className="time-placement">
                  {slot ? (
                    <>
                      <span>
                        Свободное время: {slot.start} – {slot.end}
                      </span>
                      <button
                        onClick={() =>
                          place(pending.id, selectedDay, slot.start)
                        }
                      >
                        Подтвердить время
                      </button>
                    </>
                  ) : (
                    <p>На этот день подходящего интервала нет.</p>
                  )}
                  <button onClick={closeDay}>Выбрать другой день</button>
                </div>
              )}
              {pending && !assisted && pending.estimated_minutes !== null && (
                <>
                  <form
                    className="time-placement"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const time = String(
                        new FormData(event.currentTarget).get("start"),
                      );
                      place(pending.id, selectedDay, time);
                    }}
                  >
                    <label>
                      Время начала <input type="time" name="start" required />
                    </label>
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
          day={selectedDay}
          onClose={() => setAdding(false)}
          onSave={(input, mode) => {
            const task = createTask({ ...input, planned_date: null });
            const placeOnOpenDay = dayOpen && task.estimated_minutes === null;
            const ok = store.change((current) => {
              const next = [...current, task];
              return placeOnOpenDay
                ? placeTask(
                    next,
                    task.id,
                    selectedDay,
                    null,
                    loadEvents(window.localStorage),
                  )
                : next;
            });
            if (ok) {
              setPlacement(placeOnOpenDay ? null : { id: task.id, mode });
              setNotice("");
            }
            return ok;
          }}
        />
      )}
      {eventEditor !== null && (
        <EventEditor
          event={eventEditor === "new" ? undefined : eventEditor}
          day={selectedDay}
          onClose={() => setEventEditor(null)}
          onSave={(event) => {
            const others = loadEvents(window.localStorage).filter(
              (item) => item.id !== event.id,
            );
            assertEventFree(
              event,
              createTaskRepository(window.localStorage).load(),
              others,
            );
            saveEvents(window.localStorage, [...others, event]);
            reloadEvents();
          }}
          onDelete={() => {
            saveEvents(
              window.localStorage,
              loadEvents(window.localStorage).filter(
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
