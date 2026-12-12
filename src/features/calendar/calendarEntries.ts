import type { EventInput } from "@fullcalendar/core";
import { priorityColors } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import { occursOn, type FixedEvent } from "./scheduling";
import { localDay } from "../../shared/time";

const colors = {
  coral: "#f3a487",
  peach: "#f4d19b",
  sage: "#b4c4a1",
  blue: "#aecbed",
};
export const calendarTaskColor = (priority: Task["priority"]) =>
  colors[priorityColors[priority]];

export function calendarEntries(
  tasks: Task[],
  events: FixedEvent[],
  range: { start: Date; end: Date },
) {
  const entries: EventInput[] = [];
  for (const [order, task] of tasks.entries()) {
    if (!task.planned_date) continue;
    const common = {
      title: task.title,
      color: calendarTaskColor(task.priority),
      textColor: "#354b56",
      classNames: task.completed ? ["calendar-completed"] : [],
      editable: !task.completed && task.schedule_blocks.length > 0,
      durationEditable: false,
      extendedProps: {
        taskId: task.id,
        order: task.completed ? tasks.length + events.length + order : order,
      },
    };
    entries.push({
      ...common,
      id: task.id,
      start: task.planned_date,
      allDay: true,
    });
  }
  for (const [index, event] of events.entries()) {
    for (
      const date = new Date(range.start);
      date < range.end;
      date.setDate(date.getDate() + 1)
    ) {
      const day = localDay(date);
      if (!occursOn(event, day)) continue;
      entries.push({
        id: `event-${event.id}-${day}`,
        title: event.title,
        color: "#c6c0df",
        textColor: "#354b56",
        extendedProps: {
          fixedId: event.id,
          occurrenceDay: day,
          order: tasks.length + index,
        },
        allDay: true,
        start: day,
      });
    }
  }
  return entries;
}
