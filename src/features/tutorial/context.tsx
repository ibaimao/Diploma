import { createContext, useContext, useEffect, useState } from "react";
import type { Page } from "./resume";
import type { Practice } from "./practice";

export interface Run {
  practice: Practice;
  page?: Page;
  step: string;
  initial: string;
  go: (step: string) => void;
  exit: () => void;
  error: string;
}
export const Tutorial = createContext<{ run?: Run; replay: () => void }>({
  replay: () => {},
});
export function useResumedPage() {
  const { run } = useContext(Tutorial);
  const [page] = useState(() =>
    run && run.step === run.initial ? run.page : undefined,
  );
  return page;
}
export function KeepInPlan() {
  const { run } = useContext(Tutorial);
  const [checked, check] = useState(useResumedPage()?.draft?.keep ?? false);
  const scope = run?.practice;
  useEffect(() => {
    if (scope) scope.keep = checked;
  }, [scope, checked]);
  if (!scope) return null;
  return (
    <label className="editor-toggle tutorial-keep" data-guide="keep">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          scope.keep = e.target.checked;
          check(scope.keep);
        }}
      />
      Оставить в моём плане
    </label>
  );
}
