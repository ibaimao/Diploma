import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { AccountPlan, planClient } from "./planClient";
import { TutorialHost } from "../tutorial/TutorialHost";
import { App } from "../../app/App";
import { PlannerStorage, plannerStorage } from "../../shared/plannerStorage";
import { AuthForm } from "./AuthForm";
import { ProfileForm } from "./ProfileForm";
import { AccountMenu } from "./AccountMenu";
import { accountRequest, message, type Profile } from "./api";
import "./account.css";

const empty = () => null;
const none = () => () => {};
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
  const [synced, setSynced] = useState(false);
  const client = useMemo(
    () => (accountId && entered && synced ? planClient(accountId) : null),
    [accountId, entered, synced],
  );
  const sync = useSyncExternalStore(
    client?.subscribe ?? none,
    client?.status ?? empty,
  );
  useEffect(() => client?.start(), [client]);
  const storage = useMemo(
    () => client?.storage ?? plannerStorage(`account.${accountId}.`),
    [accountId, client],
  );
  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden || editing) return;
      try {
        const result = await accountRequest(
          "session",
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (!result.profile || result.profile.id !== accountId) {
          setProfile(null);
          setEntered(false);
          setReturning(true);
        } else setProfile(result.profile);
      } catch {
        /* The plan request handles connection errors. */
      }
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [client, accountId, editing]);
  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await accountRequest("session", undefined, signal);
    if (!signal?.aborted) {
      const next = result.profile ?? null;
      setSynced(result.sync !== false);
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
    await client?.flush();
    await accountRequest("logout", {});
    client?.clear();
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
  const warning = sync?.error && client && (
    <div className="tray-warning" role="alert">
      {sync.saving && "Изменения не сохранены. "}
      {sync.error} <button onClick={client.retry}>Повторить</button>
      {sync.conflict && (
        <button onClick={client.discard}>
          Отменить мои изменения и загрузить актуальные
        </button>
      )}
    </div>
  );
  if (client && !sync?.ready)
    return (
      <main className="account-layout">
        {warning || <div role="status">Загружаем ваш план…</div>}
      </main>
    );
  if (profile && entered)
    return (
      <AccountPlan.Provider value={client}>
        <PlannerStorage.Provider value={storage}>
          {warning}
          <div inert={editing}>
            <TutorialHost
              key={profile.id + "-" + (sync?.lessonVersion ?? 0)}
              profile={profile}
            >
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
      </AccountPlan.Provider>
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
