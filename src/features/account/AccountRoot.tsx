import { useCallback, useEffect, useMemo, useState } from "react";
import { useUnplacedSync } from "../tasks/unplacedSync";
import { TutorialHost } from "../tutorial/TutorialHost";
import { App } from "../../app/App";
import { PlannerStorage, plannerStorage } from "../../shared/plannerStorage";
import { AuthForm } from "./AuthForm";
import { ProfileForm } from "./ProfileForm";
import { AccountMenu } from "./AccountMenu";
import { accountRequest, message, type Profile } from "./api";
import "./account.css";

const sessionChange = "study-planner.account.change";
function announce() {
  try {
    window.localStorage.setItem(sessionChange, crypto.randomUUID());
  } catch {
    /* The cookie still works. */
  }
}
export function AccountRoot() {
  const [profile, setProfile] = useState<Profile | null>();
  const [editing, setEditing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [returning, setReturning] = useState(() => {
    try {
      return window.localStorage.getItem(sessionChange) !== null;
    } catch {
      return false;
    }
  });
  const [error, setError] = useState("");
  const accountId = profile?.id;
  const storage = useMemo(
    () => plannerStorage(`account.${accountId}.`),
    [accountId],
  );
  const tray = useUnplacedSync(entered ? accountId : undefined, storage);
  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await accountRequest("session", undefined, signal);
    if (!signal?.aborted) {
      const next = result.profile ?? null;
      setProfile(next);
      setEditing(Boolean(next && !next.avatar));
      setEntered(Boolean(next?.avatar));
      setError("");
    }
  }, []);
  useEffect(() => {
    let controller: AbortController;
    function reload() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      setProfile(undefined);
      void load(signal).catch((cause) => {
        if (!signal.aborted) setError(message(cause));
      });
    }
    reload();
    const onStorage = (e: StorageEvent) => {
      if (e.key === sessionChange) reload();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      controller.abort();
      window.removeEventListener("storage", onStorage);
    };
  }, [load]);
  async function logout() {
    await tray.flush();
    await accountRequest("logout", {});
    window.history.replaceState(null, "", "#login");
    setProfile(null);
    setEditing(false);
    setEntered(false);
    setReturning(true);
    announce();
  }
  function closeProfile() {
    setEditing(false);
    setEntered(true);
  }
  const form = profile && (
    <ProfileForm
      profile={profile}
      close={closeProfile}
      save={(p) => {
        setProfile(p);
        closeProfile();
      }}
    />
  );
  if (profile && entered)
    return (
      <PlannerStorage.Provider value={storage}>
        <div inert={editing}>
          {tray.unavailable && (
            <p className="tray-warning" role="status">
              Неразмещённые задачи пока доступны только в этом браузере.{" "}
              <button onClick={tray.retry}>Повторить</button>
            </p>
          )}
          <TutorialHost key={profile.id} profile={profile}>
            <App
              key={profile.id}
              accountId={profile.id}
              account={(beforeLogout, tutorial) => (
                <AccountMenu
                  profile={profile}
                  tutorial={tutorial}
                  edit={() => setEditing(true)}
                  logout={async () => {
                    await beforeLogout();
                    await logout();
                  }}
                />
              )}
            />
          </TutorialHost>
        </div>
        {editing && (
          <div
            className="profile-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Редактирование профиля"
          >
            {form}
          </div>
        )}
      </PlannerStorage.Provider>
    );
  return (
    <main className="account-layout">
      {profile === undefined ? (
        <div className="account-card" role="status">
          {error || "Открываем планировщик…"}
          {error && (
            <button
              className="account-primary"
              onClick={() => void load().catch((e) => setError(message(e)))}
            >
              Повторить
            </button>
          )}
        </div>
      ) : profile ? (
        form
      ) : (
        <AuthForm
          returning={returning}
          onSignedIn={async () => {
            await load();
            const { pathname, search, hash } = window.location;
            if (hash === "#login" || hash === "#register")
              window.history.replaceState(null, "", pathname + search);
            announce();
          }}
        />
      )}
    </main>
  );
}
