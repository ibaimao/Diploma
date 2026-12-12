export type TaskColor = "coral" | "peach" | "sage" | "blue";
export type TaskPriority = "high" | "medium" | "low" | "none";
export type TaskDeadline =
  | { kind: "date"; date: string }
  | { kind: "datetime"; at: string };

/** Reserved for explicit work intervals; a deadline is never a start time. */
export interface ScheduleBlock {
  id: string;
  starts_at: string;
  ends_at: string;
}
export interface SavedPlacement {
  planned_date: string;
  planned_start?: string;
  day_tail_order?: number;
  schedule_blocks: ScheduleBlock[];
}
export interface Task {
  id: string;
  title: string;
  note?: string;
  planned_date: string | null;
  deadline: TaskDeadline | null;
  estimated_minutes: number | null;
  actual_minutes: number;
  category: string;
  priority: TaskPriority;
  completed: boolean;
  completed_on?: string;
  completed_at?: string;
  /** Local start when the user gave a time but no duration. */
  planned_start?: string;
  /** Untimed tasks appended by hand, in drop order within the day. */
  day_tail_order?: number;
  previous_placement?: SavedPlacement;
  schedule_blocks: ScheduleBlock[];
}
export type TaskInput = Omit<
  Task,
  | "id"
  | "completed"
  | "completed_on"
  | "completed_at"
  | "actual_minutes"
  | "schedule_blocks"
  | "planned_start"
  | "day_tail_order"
  | "previous_placement"
>;

// Archived reference fixture, never loaded into user storage.
export interface DemoTask {
  id: string;
  title: string;
  category: string;
  scheduleLabel: string;
  durationMinutes: number;
  color: TaskColor;
  completed: boolean;
  overdue: boolean;
}
