import type { EventInput } from "@fullcalendar/core";
import { priorityColors } from "../tasks/taskModel";
import type { Task } from "../tasks/types";
import { occursOn, eventTimeLabel, type FixedEvent } from "./scheduling";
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
  timeline = false,
) {
  const entries: EventInput[] = [];
  for (const [order, task] of tasks.entries()) {
    if (!task.planned_date) continue;
    const common = {
      title: task.title,
      color: calendarTaskColor(task.priority),
      textColor: "#354b56",
      classNames: task.completed ? ["calendar-completed"] : [],
      editable: !timeline && task.schedule_blocks.length > 0,
      durationEditable: false,
      extendedProps: { taskId: task.id, order },
    };
    if (timeline && task.planned_start) {
      entries.push({
        ...common,
        id: task.id,
        title: task.planned_start + " · " + task.title,
        start: task.planned_date + "T" + task.planned_start,
        allDay: false,
        display: "list-item",
      });
    } else if (timeline && task.schedule_blocks.length) {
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
    const timed = timeline && Boolean(event.start && event.end);
    const label = eventTimeLabel(event);
    for (
      const date = new Date(range.start);
      date < range.end;
      date.setDate(date.getDate() + 1)
    ) {
      const day = localDay(date);
      if (!occursOn(event, day)) continue;
      entries.push({
        id: `event-${event.id}-${day}`,
        title:
          timeline && !timed && label
            ? `${label} · ${event.title}`
            : event.title,
        color: "#c6c0df",
        textColor: "#354b56",
        extendedProps: { fixedId: event.id, order: tasks.length + index },
        allDay: !timed,
        start: timed ? `${day}T${event.start}` : day,
        end: timed ? `${day}T${event.end}` : undefined,
      });
    }
  }
  return entries;
}
