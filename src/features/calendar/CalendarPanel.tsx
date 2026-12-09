import { useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import ruLocale from "@fullcalendar/core/locales/ru";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { calendarEntries } from "./calendarEntries";
import { DaySchedule } from "./DaySchedule";
import { AdvancedTaskEditor } from "../tasks/TaskEditor";
import {
  createTask,
  deleteTask,
  editTask,
  toggleTask,
  sortByDeadline,
} from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import type { useTasks } from "../tasks/useTasks";
import { localDay, localDateTime } from "../../shared/time";
import {
  assistedPlanning,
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

export function CalendarPanel({
  store,
  onStartWork,
}: {
  onStartWork: (id: string) => void;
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
  const [editor, setEditor] = useState<Task | "new" | null>(null);
  const [eventEditor, setEventEditor] = useState<FixedEvent | "new" | null>(
    null,
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [events, setEvents] = useState<FixedEvent[]>([]);
  const [eventsReady, setEventsReady] = useState(false);
  const [eventError, setEventError] = useState("");
  const pending = store.tasks.find((task) => task.id === pendingId);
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
      setPendingId(null);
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
          {choosingTime ? "Выберите время начала" : "Выберите день"} для задачи «
          {pending.title}»
          <button
            onClick={() => {
              setPendingId(null);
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
              onClick={() => setEditor("new")}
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
                  <button
                    key={task.id}
                    disabled={!eventsReady}
                    onClick={() => {
                      setPendingId(task.id);
                      setNotice("");
                    }}
                  >
                    {task.title} — разместить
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
              if (task) setEditor(task);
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
              onAdd={() => setEditor("new")}
              onClose={closeDay}
              onEdit={setEditor}
              onToggle={(task) =>
                store.change((current) => toggleTask(current, task.id))
              }
              onEvent={setEventEditor}
            >
              {feedback(true)}
              {pending && pending.estimated_minutes !== null && (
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
      {editor !== null && (
        <AdvancedTaskEditor
          task={editor === "new" ? undefined : editor}
          planning={editor === "new"}
          day={selectedDay}
          onClose={() => setEditor(null)}
          onPlanningMode={(mode) => {
            if (mode === "assisted") setNotice(assistedPlanning.message);
          }}
          onSave={(input) => {
            if (editor === "new") {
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
                setPendingId(placeOnOpenDay ? null : task.id);
                setNotice("");
              }
              return ok;
            }
            return store.change((current) =>
              editTask(current, editor.id, input),
            );
          }}
          extraActions={
            editor === "new" ? undefined : (
              <>
                {!editor.completed && <button type="button" onClick={() => onStartWork(editor.id)}>Начать работу</button>}
                <button
                  type="button"
                  onClick={() => {
                    setDayOpen(false);
                    setPendingId(editor.id);
                    setEditor(null);
                  }}
                >
                  Разместить заново
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      store.change((current) => toggleTask(current, editor.id))
                    )
                      setEditor(null);
                  }}
                >
                  {editor.completed ? "Вернуть в работу" : "Выполнить задачу"}
                </button>
              </>
            )
          }
          onDelete={
            editor === "new"
              ? undefined
              : () => store.change((current) => deleteTask(current, editor.id))
          }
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
