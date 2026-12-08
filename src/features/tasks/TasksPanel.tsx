import { useState } from "react";
import { Plus } from "lucide-react";
import { TaskCard } from "./TaskCard";
import { AdvancedTaskEditor, QuickTaskEditor } from "./TaskEditor";
import { useTasks } from "./useTasks";
import {
  createTask,
  editTask,
  deleteTask,
  toggleTask,
  selectTasks,
} from "./taskModel";
import { localDay, useLocalNow } from "../../shared/time";
import type { Task } from "./types";

export function TasksPanel({ store }: { store: ReturnType<typeof useTasks> }) {
  const now = useLocalNow();
  const day = localDay(now);
  const [editor, setEditor] = useState<Task | "new" | null>(null);
  const { tasks, error, ready, change, reload } = store;
  const { daily, overdue, completed } = selectTasks(tasks, day, now);
  const allComplete =
    ready && completed.length > 0 && daily.length === 0 && overdue.length === 0;
  const renderTask = (task: Task, late: boolean) => (
    <TaskCard
      key={task.id}
      task={task}
      overdue={late}
      onEdit={() => setEditor(task)}
      onToggle={() => change((current) => toggleTask(current, task.id))}
    />
  );
  return (
    <section className="tasks-content" aria-labelledby="tasks-title">
      <header className="tasks-header">
        <h1 id="tasks-title">
          <span>Задачи на день</span>
        </h1>
        <button
          type="button"
          className="add-task-button"
          aria-label="Добавить задачу"
          disabled={!ready}
          onClick={() => setEditor("new")}
        >
          <Plus aria-hidden="true" />
        </button>
      </header>
      <div className="paper-frame">
        <div
          className="tasks-paper"
          role="region"
          aria-label="Список задач"
          tabIndex={0}
        >
          {error && (
            <div className="task-storage-error" role="alert">
              {error} <button onClick={reload}>Повторить</button>
            </div>
          )}
          <ul className="task-list" aria-label="Задачи на день">
            {daily.map((task) => renderTask(task, false))}
          </ul>
          {ready && daily.length + overdue.length + completed.length === 0 && (
            <p className="task-empty">На сегодня задач нет</p>
          )}
          {allComplete && (
            <p className="all-complete" role="status">
              Ура! Все задачи выполнены!
            </p>
          )}
          {overdue.length > 0 && (
            <>
              <h2 className="group-heading overdue-heading" id="overdue-title">
                Просроченные задачи
              </h2>
              <ul className="task-list" aria-labelledby="overdue-title">
                {overdue.map((task) => renderTask(task, true))}
              </ul>
            </>
          )}
          {completed.length > 0 && (
            <>
              {!allComplete && (
                <h2
                  className="group-heading completed-heading"
                  id="completed-title"
                >
                  Выполненные задачи
                </h2>
              )}
              <ul
                className="task-list"
                aria-labelledby={allComplete ? undefined : "completed-title"}
                aria-label={allComplete ? "Выполненные задачи" : undefined}
              >
                {completed.map((task) => renderTask(task, false))}
              </ul>
            </>
          )}
          {editor === "new" && (
            <QuickTaskEditor
              day={day}
              onClose={() => setEditor(null)}
              onSave={(input) =>
                change((current) => [...current, createTask(input)])
              }
            />
          )}
          {editor !== null && editor !== "new" && (
            <AdvancedTaskEditor
              task={editor}
              day={day}
              onClose={() => setEditor(null)}
              onSave={(input) =>
                change((current) => editTask(current, editor.id, input))
              }
              onDelete={() =>
                change((current) => deleteTask(current, editor.id))
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}
