import { useState } from "react";
import {
  EVENTS_KEY,
  loadEvents,
  assertTaskTime,
  assertEventFree,
} from "../calendar/scheduling";
import {
  createTaskRepository,
  LEGACY_TASKS_KEY,
  TASKS_KEY,
  parseTasks,
} from "../tasks/taskStorage";
import { settingsKey, readDurations } from "../timer/pomodoro";
import type { Plan } from "../../shared/plan";
import type { PlanClient } from "./planClient";
import { message, type Profile } from "./api";

type Records = Pick<Plan, "tasks" | "events" | "minutes">;
const format = "planner-backup-1";
function readLocal(prefix: string): Records {
  // Read only. Even v1 conversion must not touch the user's only copy.
  const source = {
    getItem: (key: string) => localStorage.getItem(prefix + key),
    setItem: () => {},
  };
  return {
    tasks: createTaskRepository(source).load(),
    events: loadEvents(source),
    minutes: source.getItem(settingsKey) ? readDurations(source) : null,
  };
}
function includeNew<T extends { id: string }>(current: T[], additional: T[]) {
  const known = new Set(current.map((t) => t.id));
  return [...current, ...additional.filter((t) => !known.has(t.id))];
}
function combine(current: Records, additional: Records) {
  const tasks = includeNew(current.tasks, additional.tasks);
  const events = includeNew(current.events, additional.events);
  for (const task of tasks)
    if (!task.completed) assertTaskTime(task, tasks, events);
  for (const event of events)
    assertEventFree(
      event,
      tasks,
      events.filter((e) => e.id !== event.id),
      event.title,
    );
  return { tasks, events, minutes: current.minutes ?? additional.minutes };
}
function exists(prefix: string) {
  return [TASKS_KEY, LEGACY_TASKS_KEY, EVENTS_KEY, settingsKey].some(
    (k) => localStorage.getItem(prefix + k) !== null,
  );
}

export function PlanTransfer({
  client,
  profile,
}: {
  client: PlanClient;
  profile: Profile;
}) {
  const [draft, setDraft] = useState<{ data: Records; source: string }>();
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const prefix = "account." + profile.id + ".";
  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setResult("");
    try {
      await action();
    } catch (e) {
      setResult(message(e));
    } finally {
      setBusy(false);
    }
  }
  function download() {
    void attempt(async () => {
      await client.flush();
      const { tasks, events, minutes } = client.plan;
      const blob = new Blob(
        [
          JSON.stringify({
            format,
            source: profile.login,
            tasks,
            events,
            minutes,
          }),
        ],
        { type: "application/json" },
      );
      const link = document.createElement("a");
      link.download = "planner.json";
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }
  function preview(data: Records, source: string) {
    setResult("");
    setDraft({ data, source });
  }
  function inspect(file: File) {
    setDraft(undefined);
    void attempt(async () => {
      if (file.size > 5 * 1024 * 1024)
        throw new Error(
          "Для переноса файла больше 5 МБ обратитесь к администратору.",
        );
      const record = JSON.parse(await file.text());
      if (record?.format !== format || typeof record.source !== "string")
        throw new Error("Выберите файл planner.json.");
      const tasks = parseTasks(record.tasks);
      const events = loadEvents({
        getItem: () => JSON.stringify({ version: 1, events: record.events }),
      });
      preview({ tasks, events, minutes: record.minutes }, record.source);
    });
  }
  function confirm() {
    if (!draft) return;
    void attempt(async () => {
      await client.flush();
      const old = client.plan;
      combine(old, draft.data);
      const { tasks, events, minutes } = draft.data;
      client.change({
        importing: true,
        tasks,
        events,
        ...(minutes ? { minutes } : {}),
      });
      await client.flush();
      setDraft(undefined);
      setResult(
        `Добавлено задач — ${client.plan.tasks.length - old.tasks.length}, событий — ${client.plan.events.length - old.events.length}. Действующие настройки сохранены.`,
      );
    });
  }
  return (
    <details className="plan-transfer">
      <summary>Перенос данных</summary>
      <p>
        Файл содержит личные задачи, события и настройки Pomodoro. Храните его у
        себя. Монеты и покупки через файл не переносятся.
      </p>
      <button disabled={busy} onClick={download}>
        Скачать копию плана
      </button>
      <label>
        Загрузить копию с другого устройства
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) inspect(file);
          }}
        />
      </label>
      {exists(prefix) && (
        <button
          disabled={busy}
          onClick={() =>
            void attempt(async () => preview(readLocal(prefix), profile.login))
          }
        >
          Старый план в этом браузере
        </button>
      )}
      {exists("") && (
        <button
          disabled={busy}
          onClick={() =>
            void attempt(async () =>
              preview(readLocal(""), "план без аккаунта"),
            )
          }
        >
          План до регистрации
        </button>
      )}
      {draft && (
        <div>
          <p>
            Источник — {draft.source}. Задач — {draft.data.tasks.length},
            событий — {draft.data.events.length}. Подтвердите, что это ваши
            записи. Совпадающие и удалённые записи не заменяются.
          </p>
          <button disabled={busy} onClick={confirm}>
            Добавить в аккаунт «{profile.login}»
          </button>
          <button disabled={busy} onClick={() => setDraft(undefined)}>
            Отменить перенос
          </button>
        </div>
      )}
      {result && <p role="status">{result}</p>}
    </details>
  );
}
