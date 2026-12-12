import { useEffect, useRef } from "react";
import { Draggable } from "@fullcalendar/interaction";
import type { Task } from "../tasks/types";
import { X } from "lucide-react";
import { calendarTaskColor } from "./calendarEntries";
export function UnplacedTasks({
  tasks,
  onOpen,
  onRestore,
}: {
  tasks: Task[];
  onOpen: (task: Task) => void;
  onRestore: (task: Task) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const previousCount = useRef(tasks.length);
  useEffect(() => {
    const list = grid.current;
    if (list && tasks.length > previousCount.current)
      list.scrollTop = list.scrollHeight;
    previousCount.current = tasks.length;
  }, [tasks.length]);

  useEffect(() => {
    const draggable = new Draggable(grid.current!, {
      itemSelector: ".unplaced-task",
      longPressDelay: 400,
      // Only the planner can commit the task, after checking the chosen time.
      eventData: { create: false },
    });
    return () => draggable.destroy();
  }, []);

  return (
    <section className="unscheduled" aria-labelledby="unplaced-heading">
      <h2 id="unplaced-heading">Неразмещенные задачи</h2>
      <div className="unplaced-grid" ref={grid}>
        {tasks.map((task) => (
          <div className="unplaced-item" key={task.id}>
            <button
              type="button"
              className="unplaced-task"
              data-task-id={task.id}
              title={task.title}
              style={{ backgroundColor: calendarTaskColor(task.priority) }}
              onClick={() => onOpen(task)}
            >
              {task.title}
            </button>
            {task.previous_placement && (
              <button
                type="button"
                className="restore-placement"
                aria-label="Вернуть прежнее размещение"
                title="Вернуть прежнее размещение"
                onClick={() => onRestore(task)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
