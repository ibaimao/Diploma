import { useState, type FormEvent } from "react";
import { accountRequest, message } from "./api";

type Step = "register" | "login" | "confirm" | "recover" | "reset";
const titles: Record<Step, string> = {
  register: "Регистрация",
  login: "Вход",
  confirm: "Подтверждение почты",
  recover: "Восстановление пароля",
  reset: "Новый пароль",
};
const submitLabels: Record<Step, string> = {
  register: "Создать аккаунт",
  login: "Войти",
  confirm: "Подтвердить почту",
  recover: "Получить код",
  reset: "Сохранить пароль",
};
export function AuthForm({
  onSignedIn,
  returning,
}: {
  onSignedIn: () => Promise<void>;
  returning: boolean;
}) {
  const [step, setStep] = useState<Step>(returning ? "login" : "register");
  const [email, setEmail] = useState("");
  const [login, setLogin] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function move(next: Step, info = "") {
    setStep(next);
    setError("");
    setNotice(info);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields) as Record<string, string>;
    if (values.repeat !== undefined && values.password !== values.repeat) {
      setError("Пароли должны совпадать.");
      return;
    }
    delete values.repeat;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await accountRequest(step, values);
      if (step === "register")
        move("confirm", "Введите код из письма, чтобы открыть профиль.");
      else if (step === "recover")
        move(
          "reset",
          "Если аккаунт с этой почтой существует, письмо с кодом уже в пути.",
        );
      else if (step === "reset")
        move("login", "Пароль сохранён. Войдите с новым паролем.");
      else await onSignedIn();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    if (!email) {
      setError("Введите адрес почты.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await accountRequest("resend", { email });
      setNotice(
        "Проверьте почту. Если подтверждение ещё требуется, придёт новый код.",
      );
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-card" aria-labelledby="auth-title">
      <h1 id="auth-title">{titles[step]}</h1>
      <form onSubmit={submit} key={step}>
        {(step === "register" || step === "login") && (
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
        )}
        {step !== "login" && (
          <label>
            Электронная почта
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {(step === "reset" || step === "confirm") && (
          <label>
            Код из письма
            <input
              name="code"
              required
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
            />
          </label>
        )}
        {(step === "login" || step === "reset" || step === "register") && (
          <label>
            {step === "reset" ? "Новый пароль" : "Пароль"}
            <input
              name="password"
              required
              type="password"
              minLength={step === "login" ? undefined : 8}
              autoComplete={
                step === "login" ? "current-password" : "new-password"
              }
            />
          </label>
        )}
        {(step === "register" || step === "reset") && (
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
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        <button className="account-primary" disabled={busy}>
          {submitLabels[step]}
        </button>
      </form>
      <div className="account-links">
        {step !== "login" && (
          <a
            href="#login"
            onClick={(e) => {
              e.preventDefault();
              if (!busy) move("login");
            }}
          >
            {step === "register"
              ? "Уже есть аккаунт? Войти"
              : "Вернуться ко входу"}
          </a>
        )}
        {step === "login" && (
          <>
            <button disabled={busy} onClick={() => move("recover")}>
              Забыли пароль?
            </button>
            <button disabled={busy} onClick={() => move("confirm")}>
              Подтвердить почту по коду
            </button>
            <button disabled={busy} onClick={() => move("register")}>
              Создать аккаунт
            </button>
          </>
        )}
        {step === "confirm" && (
          <button disabled={busy} onClick={resend}>
            Отправить код ещё раз
          </button>
        )}
        {step === "recover" && (
          <button disabled={busy} onClick={() => move("reset")}>
            У меня уже есть код
          </button>
        )}
      </div>
    </section>
  );
}
