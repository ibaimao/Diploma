import type { EventInput } from "@fullcalendar/core";
import { priorityColors } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import type { FixedEvent } from "./scheduling";

const colors = {
  coral: "#f3a487",
  peach: "#f4d19b",
  sage: "#b4c4a1",
  blue: "#aecbed",
};

export function calendarEntries(
  tasks: Task[],
  events: FixedEvent[],
  timeline = false,
) {
  const entries: EventInput[] = [];
  for (const [order, task] of tasks.entries()) {
    if (!task.planned_date) continue;
    const common = {
      title: task.title,
      color: colors[priorityColors[task.priority]],
      textColor: "#354b56",
      classNames: task.completed ? ["calendar-completed"] : [],
      editable: !timeline && task.schedule_blocks.length > 0,
      durationEditable: false,
      extendedProps: { taskId: task.id, order },
    };
    if (timeline && task.schedule_blocks.length) {
      for (const block of task.schedule_blocks) {
        entries.push({
          ...common,
          id: block.id,
          start: block.starts_at,
          end: block.ends_at,
        });
      }
    } else {
      entries.push({
        ...common,
        id: task.id,
        start: task.planned_date,
        allDay: true,
      });
    }
  }
  for (const [index, event] of events.entries()) {
    const common = {
      id: `event-${event.id}`,
      title: event.title,
      color: "#c6c0df",
      textColor: "#354b56",
      extendedProps: { fixedId: event.id, order: tasks.length + index },
      allDay: !timeline,
    };
    if (event.weekly) {
      entries.push({
        ...common,
        daysOfWeek: [new Date(`${event.date}T12:00`).getDay()],
        startRecur: event.date,
        ...(timeline && { startTime: event.start, endTime: event.end }),
      });
    } else {
      entries.push({
        ...common,
        start: timeline ? `${event.date}T${event.start}` : event.date,
        end: timeline ? `${event.date}T${event.end}` : undefined,
      });
    }
  }
  return entries;
}
