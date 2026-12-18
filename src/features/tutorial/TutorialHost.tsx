import { useEffect, useRef, useState, type ReactNode } from "react";
import { PawPrint, PartyPopper, X } from "lucide-react";
import { PlannerStorage, usePlannerStorage } from "../../shared/plannerStorage";
import { accountRequest, type Profile } from "../account/api";
import { Tutorial } from "./context";
import { practiceKey, practiceStorage, type Practice } from "./practice";
import { recover, type Page } from "./resume";
import { stepIndex, steps } from "./steps";
import "./tutorial.css";

const key = "study-planner.tutorial.step";
function greeting(profile: Profile, local: string | null) {
  const step = local ?? profile.tutorial;
  if (step === "welcome" && !profile.avatar) return null;
  if (step === "welcome" || step === "finish" || (step && stepIndex(step) >= 0))
    return step;
  return null;
}
function Welcome({
  step,
  start,
  close,
}: {
  step: string;
  start: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const end = step === "finish",
    first = step === "welcome";
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="tutorial-card"
      aria-labelledby="tour-heading"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {!end && (
        <button
          type="button"
          className="tour-icon"
          onClick={close}
          aria-label="Пропустить обучение"
          title="Пропустить обучение"
        >
          <X />
        </button>
      )}
      {end ? (
        <PartyPopper aria-hidden="true" />
      ) : (
        <PawPrint aria-hidden="true" />
      )}
      <h2 id="tour-heading">
        {end
          ? "Теперь ты готов!"
          : first
            ? "Добро пожаловать!"
            : "Продолжим обучение?"}
      </h2>
      {end ? (
        <>
          <p>
            Ты познакомился с основными возможностями планировщика. Создавай
            задачи, находи для них подходящее время, занимайся вместе с Pomodoro
            и заботься о своём питомце.
          </p>
          <p>Спасибо, что пробуешь наш планировщик!</p>
        </>
      ) : first ? (
        <>
          <p>
            Ты знакомишься с первой бета-версией нашего планировщика! Он поможет
            находить время для важных дел, организовывать задачи и постепенно
            формировать полезные привычки.
          </p>
          <p>
            Мы продолжаем работать над проектом. В будущем появятся улучшенная
            графика, уютная 3D-комната, трёхмерный питомец и аксессуары.
          </p>
          <p>А пока давай познакомимся с возможностями первой версии!</p>
        </>
      ) : (
        <p>
          Ты остановился на этапе «{steps[stepIndex(step)].name}». Продолжим с
          сохранённого места?
        </p>
      )}
      <button className="tour-primary" onClick={end ? close : start}>
        {end
          ? "Начать планировать"
          : first
            ? "Пройти обучение"
            : "Продолжить обучение"}
      </button>
      {!first && !end && (
        <button className="tour-link" onClick={close}>
          Завершить досрочно
        </button>
      )}
    </dialog>
  );
}

export function TutorialHost({
  profile,
  children,
}: {
  profile: Profile;
  children: ReactNode;
}) {
  const storage = usePlannerStorage();
  const [step, setStep] = useState<string | null>(() => {
    try {
      return greeting(profile, storage.getItem(key));
    } catch {
      return greeting(profile, null);
    }
  });
  const [session, setSession] = useState<{
    practice: Practice;
    initial: string;
    page?: Page;
  }>();
  const [error, setError] = useState("");
  const queue = useRef(Promise.resolve());
  const latest = useRef(0);
  const prevAvatar = useRef(profile.avatar);
  useEffect(() => {
    if (
      !prevAvatar.current &&
      profile.avatar &&
      profile.tutorial === "welcome" &&
      !session
    )
      setStep(greeting(profile, storage.getItem(key)));
    prevAvatar.current = profile.avatar;
  }, [profile, session, storage]);
  function save(next: string) {
    // The local checkpoint survives closing the tab during an in-flight write.
    try {
      storage.setItem(key, next);
    } catch {
      setError("Проверь доступ к хранилищу браузера.");
    }
    const request = ++latest.current;
    queue.current = queue.current.then(async () => {
      // A slow connection only needs the most recent pending change.
      if (request !== latest.current) return;
      try {
        await accountRequest("tutorial", { id: profile.id, step: next });
        if (request === latest.current && storage.getItem(key) === next)
          localStorage.removeItem(storage.key(key));
      } catch {
        /* The local checkpoint will be retried on the next visit. */
      }
    });
  }
  useEffect(() => {
    const retry = () => {
      try {
        const next = storage.getItem(key);
        if (next) save(next);
      } catch {
        /* storage disabled */
      }
    };
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [storage]);
  function close(done = false) {
    try {
      localStorage.removeItem(storage.key(practiceKey));
    } catch {
      /* No writes to the real plan. */
    }
    save(done ? "done" : "skipped");
    setSession(undefined);
    setStep(null);
    setError("");
  }
  function begin(resume = false) {
    try {
      const practice = practiceStorage(storage, resume, step === "welcome");
      const recovery =
        resume && step
          ? recover(step, practice.page)
          : { initial: "first-add", page: undefined };
      let { initial } = recovery;
      if (
        initial.startsWith("first-") &&
        stepIndex(initial) >= stepIndex("first-open") &&
        !practice.ids.first
      )
        initial = "first-add";
      // Re-check the saved card after reload, without submitting the form again.
      if (
        (step === "smart-place" || step === "smart-result") &&
        resume &&
        practice.ids.smart
      )
        initial = "smart-place";
      else if (initial === "smart-result") initial = "smart-add";
      if (stepIndex(initial) >= stepIndex("calendar"))
        practice.prepareCalendar();
      if (initial.startsWith("timer")) practice.prepareTimer();
      practice.enter(initial);
      setSession({
        practice,
        initial,
        page: initial === recovery.initial ? recovery.page : undefined,
      });
      setStep(initial);
      save(initial);
      setError("");
    } catch {
      setError(
        "Не удалось открыть учебные записи. Проверь доступ к хранилищу браузера.",
      );
    }
  }
  function go(next: string) {
    try {
      if (next === "calendar") session?.practice.prepareCalendar();
      if (next === "timer") session?.practice.prepareTimer();
      session?.practice.enter(next);
      setStep(next);
      setError("");
      save(next);
    } catch {
      setError(
        "Не удалось сохранить этап. Проверь свободное место в браузере.",
      );
    }
  }
  const run =
    session && step
      ? { ...session, step, go, exit: () => close(), error }
      : undefined;
  return (
    <Tutorial.Provider value={{ run, replay: () => begin(false) }}>
      <PlannerStorage.Provider
        key={session ? "practice" : "personal"}
        value={session?.practice ?? storage}
      >
        {(session && step !== "finish") || !step || step === "welcome" ? (
          children
        ) : (
          <div className="account-layout" aria-hidden="true" />
        )}
      </PlannerStorage.Provider>
      {step && (!session || step === "finish") && (
        <Welcome
          step={step}
          start={() => begin(step !== "welcome")}
          close={() => close(step === "finish")}
        />
      )}
      {!session && error && <p role="alert">{error}</p>}
    </Tutorial.Provider>
  );
}
