import { createContext, useContext } from "react";

export function plannerStorage(prefix: string) {
  return {
    key: (key: string) => prefix + key,
    getItem: (key: string) => window.localStorage.getItem(prefix + key),
    setItem: (key: string, value: string) =>
      window.localStorage.setItem(prefix + key, value),
  };
}
export const PlannerStorage = createContext(plannerStorage(""));
export const usePlannerStorage = () => useContext(PlannerStorage);
