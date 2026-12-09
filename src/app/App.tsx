import { useState } from "react";
import { Navigation } from "./Navigation";
import type { Section } from "./Navigation";
import { TasksPanel } from "../features/tasks/TasksPanel";
import { CalendarPanel } from "../features/calendar/CalendarPanel";
import { useTasks } from "../features/tasks/useTasks";
import { PomodoroPanel } from "../features/timer/PomodoroPanel";
import { usePomodoro } from "../features/timer/usePomodoro";
import { PetRoomPlaceholder } from "../features/pet/PetRoomPlaceholder";
import { FeaturePlaceholder } from "../shared/ui/FeaturePlaceholder";

export function App() {
  const pomodoro = usePomodoro();
  const taskStore = useTasks();
  const [section, setSection] = useState<Section>("tasks");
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
        <Navigation active={section} onSelect={setSection} />
        <div id="main-content" className="workspace" tabIndex={-1}>
          {section === "tasks" && <TasksPanel store={taskStore} />}
          {section === "calendar" && (
            <CalendarPanel
              store={taskStore}
              onStartWork={(id) => {
                pomodoro.startTask(id);
                setSection("timer");
              }}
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
        <PetRoomPlaceholder />
      </main>
    </div>
  );
}
