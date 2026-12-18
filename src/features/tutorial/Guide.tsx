import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import {
  find,
  following,
  hint,
  transition,
  visibleTarget,
  type Live,
  type Memory,
} from "./guideState";
import { point, steps, stepIndex } from "./steps";
import { positionCoach } from "./positionCoach";

function allowed(id: string, node: Element, anchor: HTMLElement | null) {
  if (node.closest(".tutorial-tip,.tray-warning")) return true;
  if (
    node.closest(
      ".editor-close,.options-close,[data-guide=close-day],[data-guide=timer-close],.game-error",
    )
  )
    return true;
  if (node.closest("dialog[open]")) {
    if (node.closest(point("confirmation"))) return true;
    if (node.closest(point("options")))
      return id === "smart-place" || !node.closest(point("place"));
    if (node.closest(".editor-actions"))
      return id.endsWith("-save") || id === "first-update"
        ? !!node.closest("[data-guide=save-task],[data-guide=save-event]")
        : false;
    if (
      node
        .closest("label")
        ?.querySelector('[data-guide="assisted"],[data-guide="fixed-auto"]')
    )
      return id.startsWith("smart-");
    return true;
  }
  if (node.closest(".task-details .day-close, .pom-form")) return true;
  if (id === "day-open")
    return (
      !!node.closest(
        "th[data-date]:not(.fc-day-past),td[data-date]:not(.fc-day-past)",
      ) && !node.closest(".fc-event")
    );
  if (node.closest(".shop")) {
    if (node.closest(point("price"))) return id === "buy";
    return !!node.closest(
      ".shop-categories,.shop-scroll,.product,.end-preview",
    );
  }
  if (id === "timer-choice") return !!node.closest(point("picker"));
  if (id === "drag") return false; // FullCalendar handles the drag, a click would open the task.
  if (id === "first-done" || id === "day-move" || id === "smart-result")
    return false;
  return !!anchor?.contains(node);
}

export function Guide(live: Live) {
  const { run } = live;
  const [history, setHistory] = useState<number[]>([]);
  const [back, setBack] = useState(0);
  const memory = useRef<Memory>({ editRevision: 0 });
  const tip = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [, refresh] = useState(0);
  const current = stepIndex(run.step);
  const index = back ? history[history.length - back] : current;
  const step = steps[index];
  const info = hint(live, memory.current, index);
  const dialog = Array.from(
    document.querySelectorAll<HTMLDialogElement>(
      "dialog[open]:not([data-choosing=true])",
    ),
  ).at(-1);
  const target = find(info.target);
  const retryGame = !target && find(".game-error button");
  const anchor =
    target && (!dialog || dialog.contains(target)) && !target.closest("[inert]")
      ? target
      : retryGame || null;

  function go(next: string) {
    setHistory((h) => [...h, current]);
    setBack(0);
    run.go(next);
  }
  // Native dialogs live above the document. Their content and FullCalendar
  // can mount independently of App. Refresh on real UI changes, not a timer.
  useLayoutEffect(() => {
    const update = () => refresh((n) => n + 1);
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            !(r.target as Element).closest?.(".tutorial-tip,.tour-ring") &&
            (r.type === "attributes" ||
              [...r.addedNodes, ...r.removedNodes].some(
                (n) =>
                  !(
                    n instanceof Element &&
                    n.matches(".tutorial-tip,.tour-ring")
                  ),
              )),
        )
      )
        update();
    });
    observer.observe(document.getElementById("root")!, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "open",
        "data-calendar",
        "data-task-id",
        "data-date",
        "hidden",
        "aria-pressed",
        "disabled",
        "data-choosing",
        "inert",
      ],
    });
    document.addEventListener("input", update);
    document.addEventListener("change", update);
    update();
    return () => {
      observer.disconnect();
      document.removeEventListener("input", update);
      document.removeEventListener("change", update);
    };
  }, []);
  // The card may already exist but have no dimensions yet (e.g. on resize).
  useLayoutEffect(() => {
    if (!anchor) return;
    const sizes = new ResizeObserver(() => refresh((n) => n + 1));
    sizes.observe(anchor);
    const frame = anchor.closest(
      ".fc-scrollgrid-section-body .fc-scroller-harness",
    );
    if (frame) sizes.observe(frame);
    return () => sizes.disconnect();
  }, [anchor]);
  const pending = !back ? info.pending : undefined;
  useEffect(() => {
    if (pending) live.reveal(pending);
  }, [pending?.id, pending?.day, live.reveal]);
  useEffect(() => {
    const save = () => run.practice.remember(run.step);
    const hide = () => {
      if (document.hidden) save();
    };
    save();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [run.step, run.practice]);
  useLayoutEffect(() => {
    const next = transition(live, memory.current);
    if (next && next !== run.step && !run.error) go(next);
  });
  useLayoutEffect(() => {
    if (!tip.current || !ring.current) return;
    return positionCoach(tip.current, ring.current, anchor, dialog);
  }, [index, anchor, dialog, info.text, back]);
  useEffect(() => {
    const guard = (e: Event) => {
      const el = e.target;
      if (!(el instanceof Element) || el.closest(".tutorial-tip")) return;
      // FullCalendar handles pointer presses before click. Only let the
      // example move, so a misplaced drag cannot reschedule a real task.
      if (e.type === "mousedown" || e.type === "touchstart") {
        if (!el.closest(".fc,.unplaced-task")) return;
        if (
          !back &&
          run.step === "drag" &&
          el.closest(".unplaced-task") === anchor
        )
          return;
        if (!back && run.step === "day-open" && allowed(run.step, el, anchor))
          return;
        e.stopPropagation();
        return;
      }
      if (
        e.type === "submit" &&
        !back &&
        (run.step.endsWith("-save") ||
          run.step === "first-update" ||
          el.matches(".pom-form"))
      )
        return;
      if (e.type !== "submit" && !back && allowed(run.step, el, anchor)) return;
      e.stopPropagation();
      e.preventDefault();
      tip.current?.animate?.([{ opacity: 0.65 }, { opacity: 1 }], {
        duration: 220,
      });
    };
    document.addEventListener("mousedown", guard, true);
    document.addEventListener("touchstart", guard, true);
    document.addEventListener("click", guard, true);
    document.addEventListener("submit", guard, true);
    return () => {
      document.removeEventListener("mousedown", guard, true);
      document.removeEventListener("touchstart", guard, true);
      document.removeEventListener("click", guard, true);
      document.removeEventListener("submit", guard, true);
    };
  }, [run.step, back, anchor]);
  const next = () => {
    if (back) {
      setBack((n) => n - 1);
      return;
    }
    if (!info.valid) return;
    if (info.optional) go("finish");
    else go(following(step.id));
  };
  const waiting = !back && !info.optional && !visibleTarget(target);
  return createPortal(
    <>
      <div className="tour-ring" ref={ring} aria-hidden="true" />
      <aside
        ref={tip}
        data-step={step.id}
        className="tutorial-tip"
        role="region"
        aria-label="Обучение"
      >
        <div className="tour-heading">
          <button
            type="button"
            className="tour-icon"
            title="Предыдущая подсказка"
            aria-label="Предыдущая подсказка"
            disabled={back === history.length}
            onClick={() => setBack((n) => n + 1)}
          >
            <ArrowLeft />
          </button>
          <strong>{step.name}</strong>
          <span>
            {index + 1}/{steps.length}
          </span>
          <button
            type="button"
            className="tour-icon"
            title="Завершить обучение досрочно"
            aria-label="Завершить обучение досрочно"
            onClick={run.exit}
          >
            <X />
          </button>
        </div>
        <progress
          max={steps.length}
          value={index + 1}
          aria-label="Прогресс обучения"
        />
        <p key={step.id} aria-live="polite">
          {retryGame
            ? "Не удалось загрузить данные. Нажми «Повторить»."
            : info.text}
        </p>
        {pending && (
          <button
            type="button"
            className="tour-primary"
            onClick={() => live.reveal(pending)}
          >
            Показать задачу
          </button>
        )}
        {!pending && (!!back || !info.action || info.optional) && (
          <button
            type="button"
            className="tour-primary"
            disabled={!back && (!info.valid || waiting)}
            onClick={next}
          >
            {(!back && info.optional) || "Далее"}
          </button>
        )}
      </aside>
    </>,
    dialog ?? document.body,
  );
}
