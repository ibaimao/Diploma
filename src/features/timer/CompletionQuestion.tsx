import { useEffect, useRef } from "react";

export function CompletionQuestion({
  title,
  onContinue,
  onComplete,
  error,
}: {
  title: string;
  onContinue: () => void;
  onComplete: () => void;
  error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="task-dialog"
      aria-labelledby="completion-question"
      onCancel={(event) => event.preventDefault()}
    >
      <h2 id="completion-question">Задача завершена?</h2>
      <p>{title}</p>
      {error && <p role="alert">{error}</p>}
      <div className="editor-actions">
        <button onClick={onContinue}>Ещё нет</button>
        <button onClick={onComplete}>Да</button>
      </div>
    </dialog>
  );
}
