import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Pause, Play, X } from "lucide-react";
import { localDay, useLocalNow } from "../../shared/time";
import { sortByDeadline } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import type { usePomodoro } from "./usePomodoro";
import {
  validMinutes,
  defaults,
  limits,
  type Durations,
  type Phase,
  type Session,
} from "./pomodoro";
import tomato from "./art/tomato.png";
import emptyTomato from "./art/tomato-empty.png";
import tea from "./art/tea.png";
import sofa from "./art/sofa.png";
import reset from "./art/reset.png";
import settings from "./art/settings.png";
import "./pomodoro.css";

const phases = {
  work: { label: "Работа", art: tomato },
  short: { label: "Короткий перерыв", art: tea },
  long: { label: "Длинный перерыв", art: sofa },
};

function Art({ src }: { src: string }) {
  return (
    <span className="pom-art" aria-hidden="true">
      <img src={src} alt="" />
    </span>
  );
}

function Dial({ session }: { session: Session }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (session.endsAt === null) return;
    const interval = window.setInterval(() => refresh((n) => n + 1), 200);
    return () => window.clearInterval(interval);
  }, [session.endsAt]);
  const left =
    session.endsAt === null
      ? session.remaining
      : Math.max(0, session.endsAt - Date.now());
  const seconds = Math.ceil(left / 1000);
  const fraction = Math.min(1, left / session.duration);
  const angle = -2 * Math.PI * fraction;
  return (
    <div
      className={`pom-dial pom-${session.phase}`}
      data-phase={session.phase}
      style={{ "--remaining-angle": `${fraction * 360}deg` } as CSSProperties}
    >
      <div className="pom-ring" />
      <div
        className="pom-marker"
        style={{
          left: `${50 + 47.5 * Math.sin(angle)}%`,
          top: `${50 - 47.5 * Math.cos(angle)}%`,
        }}
      >
        <Art src={phases[session.phase].art} />
      </div>
      <span className="pom-count" role="timer" aria-label="Осталось времени">
        {String(Math.floor(seconds / 60)).padStart(2, "0")}:
        {String(seconds % 60).padStart(2, "0")}
      </span>
      <span className="pom-phase">{phases[session.phase].label}</span>
    </div>
  );
}

function SettingsForm({
  minutes,
  save,
  close,
}: {
  minutes: Durations;
  save: (v: Durations) => void;
  close: () => void;
}) {
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(() => ({
    work: String(minutes.work),
    short: String(minutes.short),
    long: String(minutes.long),
  }));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = {
      work: Number(data.get("work")),
      short: Number(data.get("short")),
      long: Number(data.get("long")),
    };
    if (
      !(Object.keys(next) as Phase[]).every((phase) =>
        validMinutes(next[phase], phase),
      )
    ) {
      setError("Проверьте длительность выбранных фаз.");
      return;
    }
    persist(next);
  }
  function persist(next: Durations) {
    try {
      save(next);
      close();
    } catch {
      setError("Не удалось сохранить настройки в браузере.");
    }
  }
  return (
    <form data-guide="durations" className="pom-form" onSubmit={submit}>
      {(Object.keys(phases) as Phase[]).map((phase) => (
        <label key={phase}>
          {phases[phase].label}, мин
          <input
            type="number"
            name={phase}
            value={draft[phase]}
            onChange={(e) => setDraft({ ...draft, [phase]: e.target.value })}
            required
            min={1}
            max={limits[phase]}
            step={1}
          />
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="editor-actions">
        <button
          className="action-pill action-blue"
          type="button"
          onClick={() => {
            setDraft({
              work: String(defaults.work),
              short: String(defaults.short),
              long: String(defaults.long),
            });
            setError("");
          }}
        >
          Сбросить настройки
        </button>
        <button className="action-pill action-green">Сохранить</button>
      </div>
    </form>
  );
}

function TaskPicker({
  tasks,
  select,
}: {
  tasks: Task[];
  select: (id: string) => void;
}) {
  const today = localDay(useLocalNow());
  const choices = sortByDeadline(
    tasks.filter((task) => task.planned_date === today && !task.completed),
  );
  return choices.length ? (
    <ul data-guide="picker" className="pom-choices">
      {choices.map((task) => (
        <li key={task.id}>
          <button onClick={() => select(task.id)}>{task.title}</button>
        </li>
      ))}
    </ul>
  ) : (
    <p>На сегодня нет незавершённых задач.</p>
  );
}

export function PomodoroPanel({
  timer,
  tasks,
}: {
  timer: ReturnType<typeof usePomodoro>;
  tasks: Task[];
}) {
  const [overlay, setOverlay] = useState<"settings" | "tasks" | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  function open(kind: "settings" | "tasks", button: HTMLElement) {
    trigger.current = button;
    setOverlay(kind);
  }
  function close() {
    setOverlay(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  useEffect(() => {
    if (overlay)
      dialog.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, [overlay]);
  const current = tasks.find((task) => task.id === timer.taskId);
  const running = timer.session.endsAt !== null;
  return (
    <section className="tasks-content" aria-labelledby="pom-title">
      <header className="tasks-header">
        <h1 id="pom-title">
          <span>Pomodoro</span>
        </h1>
      </header>
      <div className="paper-frame pom-frame">
        <div className="pom-layout" inert={overlay !== null}>
          <button
            data-guide="settings"
            className="pom-settings"
            aria-label="Настройки Pomodoro"
            onClick={(e) => open("settings", e.currentTarget)}
          >
            <Art src={settings} />
          </button>
          <div className="pom-center">
            <Dial session={timer.session} />
            <div className="pom-actions">
              <button
                className={running ? "pom-pause" : "pom-start"}
                data-guide="toggle"
                onClick={timer.toggle}
              >
                {running ? (
                  <Pause aria-hidden="true" />
                ) : (
                  <Play fill="currentColor" aria-hidden="true" />
                )}{" "}
                {running ? "Пауза" : "Старт"}
              </button>
              <button
                data-guide="reset"
                className="pom-reset"
                onClick={timer.reset}
              >
                <Art src={reset} />
                Сброс
              </button>
            </div>
          </div>
          <div className="pom-footer">
            <div>
              Текущая задача
              <div className="pom-current">
                <button
                  data-guide="choose-task"
                  aria-label={
                    current
                      ? `Выбрать задачу: ${current.title}`
                      : "Выбрать задачу"
                  }
                  onClick={(e) => open("tasks", e.currentTarget)}
                >
                  {current?.title ?? "Выбрать задачу"}
                </button>
                {current && (
                  <button
                    type="button"
                    className="pom-detach"
                    title="Отвязать задачу"
                    aria-label="Отвязать задачу"
                    onClick={() => timer.setTaskId(null)}
                  >
                    <X aria-hidden="true" size={18} />
                  </button>
                )}
              </div>
            </div>
            <div>
              Раунд {timer.session.round} из 4
              <div
                data-guide="rounds"
                className="pom-rounds"
                aria-hidden="true"
              >
                {[1, 2, 3, 4].map((n) => (
                  <Art
                    key={n}
                    src={n <= timer.session.round ? tomato : emptyTomato}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        {overlay && (
          <div className="pom-shade">
            <div
              className="pom-window"
              ref={dialog}
              role="dialog"
              aria-labelledby="pom-window-title"
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
              }}
            >
              <div className="pom-window-head">
                <h2 id="pom-window-title">
                  {overlay === "settings"
                    ? "Настройки Pomodoro"
                    : "Выбрать задачу"}
                </h2>
                <button
                  data-guide="timer-close"
                  aria-label="Закрыть окно"
                  onClick={close}
                >
                  <X />
                </button>
              </div>
              {overlay === "settings" ? (
                <SettingsForm
                  minutes={timer.minutes}
                  save={timer.saveMinutes}
                  close={close}
                />
              ) : (
                <TaskPicker
                  tasks={tasks}
                  select={(id) => {
                    timer.setTaskId(id);
                    close();
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
