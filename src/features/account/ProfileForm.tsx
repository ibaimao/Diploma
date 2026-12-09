import { useState, type FormEvent } from "react";
import { accountRequest, goals, message, portraits, type Profile } from "./api";

export function ProfileForm({
  profile,
  save,
  close,
}: {
  profile: Profile;
  save: (p: Profile) => void;
  close: () => void;
}) {
  const [avatar, setAvatar] = useState(profile.avatar);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!avatar) {
      setError("Выберите портрет.");
      return;
    }
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await accountRequest("profile", {
        id: profile.id,
        avatar,
        name: String(fields.get("name")),
        goal: String(fields.get("goal")),
      });
      if (!result.profile) throw new Error("Не удалось сохранить профиль.");
      save(result.profile);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-card" aria-labelledby="profile-title">
      <h1 id="profile-title">Ваш профиль</h1>
      <form onSubmit={submit}>
        <fieldset className="portrait-options">
          <legend>Аватар</legend>
          <div>
            {(Object.keys(portraits) as (keyof typeof portraits)[]).map(
              (id) => (
                <label key={id} title={portraits[id]}>
                  <input
                    type="radio"
                    name="avatar"
                    value={id}
                    aria-label={portraits[id]}
                    checked={id === avatar}
                    onChange={() => setAvatar(id)}
                  />
                  <img src={`/avatars/${id}.png`} alt="" />
                </label>
              ),
            )}
          </div>
        </fieldset>
        <label>
          Имя
          <input
            name="name"
            autoComplete="nickname"
            maxLength={64}
            defaultValue={profile.display_name}
            required
          />
        </label>
        <label>
          Цель <small>(по желанию)</small>
          <select name="goal" defaultValue={profile.goal ?? ""}>
            <option value="">Без цели</option>
            {Object.entries(goals).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="account-primary" disabled={busy}>
          Сохранить профиль
        </button>
      </form>
      <div className="account-links">
        <button disabled={busy} onClick={close}>
          {profile.avatar ? "Отмена" : "Заполнить позже"}
        </button>
      </div>
    </section>
  );
}
