import { useEffect, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { message, type Profile } from "./api";

function Portrait({ profile }: { profile: Profile }) {
  return profile.avatar ? (
    <img src={`/avatars/${profile.avatar}.png`} alt="" />
  ) : (
    <UserRound aria-hidden="true" />
  );
}
export function AccountMenu({
  profile,
  edit,
  tutorial,
  logout,
}: {
  profile: Profile;
  edit: () => void;
  tutorial: () => void;
  logout: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target))
        setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", click);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="account-menu" ref={ref}>
      <button
        className="account-avatar"
        aria-label="Аккаунт"
        ref={trigger}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Portrait profile={profile} />
      </button>
      {open && (
        <section className="account-popover" aria-label="Меню аккаунта">
          <div className="account-identity">
            <span className="account-avatar">
              <Portrait profile={profile} />
            </span>
            <strong>{profile.display_name}</strong>
          </div>
          <button disabled={busy} onClick={edit}>
            Изменить профиль
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setOpen(false);
              tutorial();
            }}
          >
            Пройти обучение
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await logout();
              } catch (cause) {
                setError(message(cause));
              } finally {
                setBusy(false);
              }
            }}
          >
            Выйти
          </button>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </div>
  );
}
