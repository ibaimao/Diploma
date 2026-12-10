import { useState, type FormEvent } from "react";
import { accountRequest, message } from "./api";

export function AuthForm({
  onSignedIn,
  returning,
}: {
  onSignedIn: () => Promise<void>;
  returning: boolean;
}) {
  const [registering, setRegistering] = useState(!returning);
  const [login, setLogin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    if (registering && values.password !== values.repeat) {
      setError("Пароли должны совпадать.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await accountRequest(registering ? "register" : "login", values);
      await onSignedIn();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  function switchForm() {
    if (busy) return;
    setError("");
    setRegistering(!registering);
  }
  return (
    <section className="account-card" aria-labelledby="auth-title">
      <h1 id="auth-title">{registering ? "Регистрация" : "Вход"}</h1>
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
        {error && <p role="alert">{error}</p>}
        <button className="account-primary" disabled={busy}>
          {registering ? "Создать аккаунт" : "Войти"}
        </button>
      </form>
      <div className="account-links">
        {registering ? (
          <a
            href="#login"
            onClick={(event) => {
              event.preventDefault();
              switchForm();
            }}
          >
            Уже есть аккаунт? Войти
          </a>
        ) : (
          <button disabled={busy} onClick={switchForm}>
            Создать аккаунт
          </button>
        )}
      </div>
    </section>
  );
}
