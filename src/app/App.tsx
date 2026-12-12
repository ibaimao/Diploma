import { useState, type ReactNode } from "react";
import { Navigation } from "./Navigation";
import type { Section } from "./Navigation";
import { TasksPanel } from "../features/tasks/TasksPanel";
import {
  CalendarPanel,
  type Placement,
} from "../features/calendar/CalendarPanel";
import { useTasks } from "../features/tasks/useTasks";
import { PomodoroPanel } from "../features/timer/PomodoroPanel";
import { CompletionQuestion } from "../features/timer/CompletionQuestion";
import { usePomodoro } from "../features/timer/usePomodoro";
import { PetRoomPlaceholder } from "../features/pet/PetRoomPlaceholder";
import { FeaturePlaceholder } from "../shared/ui/FeaturePlaceholder";

import { TaskDetails } from "../features/tasks/TaskDetails";
import { AdvancedTaskEditor } from "../features/tasks/TaskEditor";
import { editTask, deleteTask } from "../features/tasks/taskModel";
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

export function App({ account }: { account?: ReactNode }) {
  const storage = usePlannerStorage();
  const [reveal, setReveal] = useState<{ id: string; day: string } | null>(
    null,
  );
  const taskStore = useTasks();
  const pomodoro = usePomodoro(taskStore);
  const [section, setSection] = useState<Section>("tasks");
  const [selection, setSelection] = useState<{
    id: string;
    edit: boolean;
  } | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const task = taskStore.tasks.find((item) => item.id === selection?.id);
  function navigate(next: Section) {
    setSelection(null);
    setPlacement(null);
    setReveal(null);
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
    setPlacement(null);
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
          Задачи сохраняются в этом браузере. В календаре можно вручную
          планировать задачи. В комнате показана иллюстрация кота. Таймер
          Pomodoro помогает чередовать работу и перерывы.
        </p>
        {account}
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
                placement={placement}
                setPlacement={setPlacement}
                onOpen={open}
                onToggle={pomodoro.toggleCompletion}
              />
            )}
            {section === "timer" && (
              <PomodoroPanel tasks={taskStore.tasks} timer={pomodoro} />
            )}
            {section === "rewards" && (
              <FeaturePlaceholder
                title="Задания за монетки"
                description="Раздел пока не реализован. Заданий за монетки и наград пока нет."
              />
            )}
            {section === "shop" && (
              <FeaturePlaceholder
                title="Магазин предметов"
                description="Раздел пока не реализован. Покупки и платежи недоступны."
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
                  setPlacement({ id: task.id, draft: input, chooseDay: true });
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
        <PetRoomPlaceholder />
      </main>
    </div>
  );
}
