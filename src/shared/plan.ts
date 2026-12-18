import type { Task } from "../features/tasks/types";
import type { FixedEvent } from "../features/calendar/scheduling";
import type { Durations, Session } from "../features/timer/pomodoro";

export interface ActiveTimer {
  taskId: string | null;
  run: string | null;
  sequence: number;
  elapsed: number;
  at: number;
  session: Session;
  reviewing: boolean;
}
export interface Plan {
  tasks: Task[];
  events: FixedEvent[];
  minutes: Durations | null;
  timer: ActiveTimer | null;
  lesson: { step: string; examples: string | null };
}
export type TimerCommand =
  | { kind: "select" | "start"; taskId: string | null }
  | { kind: "resume" | "pause" | "reset" | "tick" };
export type PlanChange = Partial<Omit<Plan, "timer">> & {
  command?: TimerCommand;
  importing?: boolean;
};
export interface Snapshot {
  revision: number;
  plan: Plan;
  serverTime: number;
  lastWrite?: string;
}
