import type { Durations } from "../features/timer/pomodoro.ts";

export type Category = "coat" | "hat" | "neck" | "clothes" | "room";
export type Period = "day" | "week";
export interface Quest {
  id: string;
  period: Period;
  metric: "tasks" | "minutes" | "cycles" | "pomodoros" | "purchases";
  title: string;
  target: number;
  reward: number;
}
export interface Item {
  id: string;
  category: Category;
  name: string;
  price: number;
  art: string;
  retired?: number;
  is_bowl?: number;
}
export interface GameView {
  balance: number;
  quests: (Quest & { progress: number; completed: boolean })[];
  items: Item[];
  inventory: string[];
  equipped: Partial<Record<Category, string>>;
}
export type TimerReport = {
  type: "begin" | "timer";
  run: string;
  at: number;
  sequence: number;
  minutes: Durations;
  elapsed: number;
  running: boolean;
};
export type GameAction =
  | { type: "state" }
  | { type: "create"; task: string }
  | TimerReport
  | { type: "buy" | "equip"; item: string }
  | { type: "remove"; category: Category };
