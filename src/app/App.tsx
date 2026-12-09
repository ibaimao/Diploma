import { useState } from "react";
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
import { localDay } from "../shared/time";

export function App() {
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
    setSection(next);
  }
  const open = (item: Task) => setSelection({ id: item.id, edit: false });
  function save(input: TaskInput) {
    return (
      !!task && taskStore.change((current) => editTask(current, task.id, input))
    );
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
        <Navigation active={section} onSelect={navigate} />
        <div id="main-content" className="workspace" tabIndex={-1}>
          <div
            className="workspace-view"
            inert={Boolean(task && !selection?.edit)}
          >
            {section === "tasks" && (
              <TasksPanel
                store={taskStore}
                onOpen={open}
                onToggle={pomodoro.toggleCompletion}
              />
            )}
            {section === "calendar" && (
              <CalendarPanel
                store={taskStore}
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
                day={localDay(new Date())}
                onSave={save}
                onClose={() => setSelection(null)}
                onDelete={() =>
                  taskStore.change((current) => deleteTask(current, task.id))
                }
                onReschedule={(input, mode) => {
                  if (!save(input)) return false;
                  setPlacement({ id: task.id, mode, chooseDay: true });
                  setSection("calendar");
                  return true;
                }}
              />
            ) : (
              <TaskDetails
                task={task}
                runningSince={
                  task.id === pomodoro.taskId ? pomodoro.since : null
                }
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
