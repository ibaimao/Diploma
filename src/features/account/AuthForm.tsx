import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { accountRequest, message } from "./api";

function subscribeToScreen(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function authScreen() {
  return window.location.hash;
}

export function AuthForm({
  onSignedIn,
  returning,
}: {
  onSignedIn: () => Promise<void>;
  returning: boolean;
}) {
  const screen = useSyncExternalStore(subscribeToScreen, authScreen);
  const registering =
    screen === "#register" || (screen !== "#login" && !returning);
  const [login, setLogin] = useState("");
  const [error, setError] = useState<{
    registering: boolean;
    message: string;
  }>();
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [registering]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    if (registering && values.password !== values.repeat) {
      setError({ registering, message: "Пароли должны совпадать." });
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await accountRequest(registering ? "register" : "login", values);
      await onSignedIn();
    } catch (cause) {
      setError({ registering, message: message(cause) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-card" aria-labelledby="auth-title">
      <h1 id="auth-title" ref={title} tabIndex={-1}>
        {registering ? "Регистрация" : "Вход"}
      </h1>
      <form onSubmit={submit} key={registering ? "register" : "login"}>
        <label>
          Логин
          <input
            name="login"
            required
            autoComplete="username"
            minLength={3}
            maxLength={32}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label>
          Пароль
          <input
            name="password"
            type="password"
            required
            minLength={registering ? 8 : undefined}
            autoComplete={registering ? "new-password" : "current-password"}
          />
        </label>
        {registering && (
          <label>
            Повторить пароль
            <input
              name="repeat"
              required
              type="password"
              autoComplete="new-password"
            />
          </label>
        )}
        {error?.registering === registering && (
          <p role="alert">{error.message}</p>
        )}
        <button className="account-primary" disabled={busy}>
          {registering ? "Создать аккаунт" : "Войти"}
        </button>
      </form>
      <div className="account-links">
        <a
          href={registering ? "#login" : "#register"}
          aria-disabled={busy}
          onClick={(event) => {
            if (busy) event.preventDefault();
            else setError(undefined);
          }}
        >
          {registering ? "Уже есть аккаунт? Войти" : "Создать аккаунт"}
        </a>
      </div>
    </section>
  );
}
