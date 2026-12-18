import { AccountPlan } from "../features/account/planClient";
import { Tutorial } from "../features/tutorial/context";
import { Guide } from "../features/tutorial/Guide";
import { initialSection } from "../features/tutorial/steps";
import { useContext, useState, type ReactNode } from "react";
import { Navigation } from "./Navigation";
import type { Section } from "./Navigation";
import { TasksPanel } from "../features/tasks/TasksPanel";
import { CalendarPanel } from "../features/calendar/CalendarPanel";
import { useTasks } from "../features/tasks/useTasks";
import { PomodoroPanel } from "../features/timer/PomodoroPanel";
import { CompletionQuestion } from "../features/timer/CompletionQuestion";
import { usePomodoro } from "../features/timer/usePomodoro";
import { PetRoom } from "../features/pet/PetRoom";
import { GamePanel } from "../features/game/GamePanel";
import { useGame } from "../features/game/useGame";
import type { Item } from "../shared/game";

import { TaskDetails } from "../features/tasks/TaskDetails";
import { AdvancedTaskEditor } from "../features/tasks/TaskEditor";
import { editTask, deleteTask, unplaceTask } from "../features/tasks/taskModel";
import type { Task, TaskInput } from "../features/tasks/types";
import { usePlannerStorage } from "../shared/plannerStorage";
import { placeTask, loadEvents } from "../features/calendar/scheduling";
import {
  isSlotAvailable,
  slotClock,
  type Slot,
} from "../features/calendar/smartPlanning";
import { readDurations } from "../features/timer/pomodoro";
import { localDay } from "../shared/time";

export function App({
  account,
  accountId,
}: {
  account?: (
    beforeLogout: () => Promise<void>,
    tutorial: () => void,
  ) => ReactNode;
  accountId?: string;
}) {
  const storage = usePlannerStorage();
  const synced = useContext(AccountPlan);
  const { run, replay } = useContext(Tutorial);
  const [reveal, setReveal] = useState<{
    id: string;
    day: string | null;
  } | null>(null);
  const [section, setSection] = useState<Section>(() =>
    run ? initialSection(run.initial) : "tasks",
  );
  const [preview, tryOn] = useState<Item | null>(null);
  const game = useGame(accountId, section === "shop" || section === "rewards");
  const taskStore = useTasks((id) => {
    if (!synced && !run?.practice.isExample(id)) game.created(id);
  });
  const pomodoro = usePomodoro(
    taskStore,
    accountId && !run && !synced ? game.report : undefined,
    !!run,
  );
  const outfit =
    game.view?.items.filter(
      (item) =>
        (preview?.category === item.category
          ? preview.id
          : game.view?.equipped[item.category]) === item.id,
    ) ?? [];
  const [selection, setSelection] = useState<{
    id: string;
    edit: boolean;
  } | null>(
    run?.initial === "first-update" && run.practice.ids.first
      ? { id: run.practice.ids.first, edit: true }
      : null,
  );
  const task = taskStore.tasks.find((item) => item.id === selection?.id);
  function navigate(next: Section) {
    setSelection(null);
    setReveal(null);
    tryOn(null);
    if (next === "shop" || next === "rewards") pomodoro.pulse();
    setSection(next);
  }
  const open = (item: Task) => setSelection({ id: item.id, edit: false });
  function save(input: TaskInput, start?: string) {
    return (
      !!task &&
      taskStore.changeOrThrow((current) =>
        editTask(current, task.id, input, readDurations(storage), start),
      )
    );
  }
  function confirmSlot(draft: Task, slot: Slot, editing: boolean) {
    taskStore.changeOrThrow((current) => {
      const previous = current.find((item) => item.id === draft.id);
      if (editing && !previous) throw new Error("Задача уже удалена.");
      const events = loadEvents(storage);
      const settings = readDurations(storage);
      if (!isSlotAvailable(slot, draft, current, events, new Date(), settings))
        throw new Error(
          "Это время больше недоступно. Выберите другой вариант или повторите подбор.",
        );
      const updated = previous
        ? current.map((item) =>
            item.id === draft.id
              ? {
                  ...item,
                  title: draft.title,
                  note: draft.note,
                  estimated_minutes: draft.estimated_minutes,
                  category: draft.category,
                  priority: draft.priority,
                  deadline: draft.deadline,
                }
              : item,
          )
        : [...current, draft];
      return placeTask(
        updated,
        draft.id,
        slot.day,
        slotClock(slot.start),
        events,
        settings,
      );
    });
    setSelection(null);
    setReveal({ id: draft.id, day: slot.day });
    setSection("calendar");
  }
  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Перейти к задачам
      </a>
      <main
        className="planner"
        aria-label="Планировщик для учёбы"
        aria-describedby="prototype-description"
      >
        <p id="prototype-description" className="sr-only">
          Задачи сохраняются в аккаунте. В календаре можно вручную планировать
          задачи. В комнате показана иллюстрация кота. Таймер Pomodoro помогает
          чередовать работу и перерывы.
        </p>
        {account?.(
          () => {
            pomodoro.suspend();
            return game.flush();
          },
          () => {
            pomodoro.saveForReload();
            replay();
          },
        )}
        <Navigation active={section} onSelect={navigate} />
        <div id="main-content" className="workspace" tabIndex={-1}>
          <div
            className="workspace-view"
            inert={Boolean(task && !selection?.edit)}
          >
            {section === "tasks" && (
              <TasksPanel
                onPlace={confirmSlot}
                store={taskStore}
                onOpen={open}
                onToggle={pomodoro.toggleCompletion}
              />
            )}
            {section === "calendar" && (
              <CalendarPanel
                onPlace={confirmSlot}
                store={taskStore}
                onReveal={setReveal}
                reveal={reveal}
                onOpen={open}
                onToggle={pomodoro.toggleCompletion}
              />
            )}
            {section === "timer" && (
              <PomodoroPanel tasks={taskStore.tasks} timer={pomodoro} />
            )}
            {(section === "shop" || section === "rewards") && (
              <GamePanel
                section={section}
                game={game}
                preview={preview}
                tryOn={tryOn}
              />
            )}
          </div>
          {task &&
            (selection?.edit ? (
              <AdvancedTaskEditor
                task={task}
                planning={task.planned_date === null}
                day={localDay(new Date())}
                onPlace={confirmSlot}
                onSave={(input, _mode, start) => save(input, start)}
                onClose={() => setSelection(null)}
                onDelete={() =>
                  taskStore.change((current) => deleteTask(current, task.id))
                }
                onReschedule={(input) => {
                  taskStore.changeOrThrow((current) =>
                    unplaceTask(current, task.id, input),
                  );
                  setReveal({ id: task.id, day: null });
                  setSection("calendar");
                  return true;
                }}
              />
            ) : (
              <TaskDetails
                task={task}
                error={taskStore.error}
                onClose={() => setSelection(null)}
                onEdit={() => setSelection({ id: task.id, edit: true })}
                onStart={() => {
                  pomodoro.startTask(task.id);
                  navigate("timer");
                }}
                onToggle={() => {
                  if (pomodoro.toggleCompletion(task)) setSelection(null);
                }}
              />
            ))}
        </div>
        {pomodoro.reviewTask && (
          <CompletionQuestion
            title={pomodoro.reviewTask.title}
            error={taskStore.error}
            onContinue={pomodoro.continueCycle}
            onComplete={() =>
              pomodoro.reviewTask &&
              pomodoro.toggleCompletion(pomodoro.reviewTask)
            }
          />
        )}
        <PetRoom items={outfit} />
      </main>
      {run && run.step !== "finish" && taskStore.ready && (
        <Guide
          run={run}
          section={section}
          tasks={taskStore.tasks}
          timer={pomodoro}
          view={game.view}
          preview={preview}
          reveal={setReveal}
        />
      )}
    </div>
  );
}
