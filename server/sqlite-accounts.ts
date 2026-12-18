import { unplacedRequest, emptyPlan, stalePlan } from "./unplaced.ts";
import { initGame, localGame } from "./sqlite-game.ts";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  AccountError,
  accountFields,
  accountResponse,
  cookie,
  invalidLogin,
  limited,
  loginFields,
  profileFields,
  tutorialStep,
  validateRegistration,
  validateRequest,
} from "./account-http.ts";

const sessionCookie = "__Host-planner-local";
const sessionSeconds = 30 * 86400;
const loginWindow = 15 * 60 * 1000;
const profileColumns =
  "id, login, display_name, avatar, planning_areas, tutorial";
const areasColumn =
  "planning_areas TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(planning_areas) AND json_type(planning_areas) = 'array')";

function readProfile(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  const { planning_areas, ...profile } = row;
  return { ...profile, planning_areas: JSON.parse(String(planning_areas)) };
}

function migrateProfile(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const columns = db.prepare("PRAGMA table_info(accounts)").all();
    if (!columns.some(({ name }) => name === "planning_areas")) {
      db.exec(`
        ALTER TABLE accounts ADD COLUMN ${areasColumn};
        UPDATE accounts SET planning_areas = json_array(goal)
        WHERE goal IN ('study', 'work', 'daily');
      `);
    }
    if (!columns.some(({ name }) => name === "tutorial"))
      db.exec(
        "ALTER TABLE accounts ADD COLUMN tutorial TEXT NOT NULL DEFAULT 'idle'",
      );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function sessionHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function openLocalAccounts(file: string) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      login TEXT NOT NULL,
      normalized_login TEXT NOT NULL UNIQUE,
      password_salt BLOB NOT NULL,
      password_hash BLOB NOT NULL,
      display_name TEXT NOT NULL,
      avatar TEXT,
      ${areasColumn}
    );
    CREATE TABLE IF NOT EXISTS unplaced_tasks (
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_attempts (
      login TEXT NOT NULL,
      ip TEXT NOT NULL,
      attempted_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS login_attempts_login ON login_attempts(login, attempted_at);
    CREATE INDEX IF NOT EXISTS login_attempts_ip ON login_attempts(ip, attempted_at);
  `);
  try {
    migrateProfile(db);
    initGame(db);
    // In the same statement as registration. Never backfill existing accounts.
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS planner_welcome AFTER INSERT ON accounts
      BEGIN
        UPDATE accounts SET tutorial='welcome' WHERE id=NEW.id;
        INSERT INTO game_wallets(account_id,balance,progress,inventory,equipped,clock)
          VALUES(NEW.id,20,'{}','[]','{}','null');
        INSERT INTO game_operations(account_id,operation_key,amount)
          VALUES(NEW.id,'welcome',20);
      END;
    `);
  } catch (error) {
    db.close();
    throw error;
  }

  function startSession(headers: Headers, id: string, now: number) {
    const token = randomBytes(32).toString("base64url");
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(
      sessionHash(token),
      id,
      now + sessionSeconds * 1000,
    );
    setSession(headers, token, sessionSeconds);
  }

  function setSession(headers: Headers, token: string, age: number) {
    headers.append(
      "Set-Cookie",
      `${sessionCookie}=${token}; Max-Age=${age}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    );
  }

  async function handle(request: Request, action: string, headers: Headers) {
    validateRequest(request, action);
    const body = await accountFields(request, action);
    const { field } = body;
    const now = Date.now();
    const token = cookie(request, sessionCookie);
    const tokenHash = token ? sessionHash(token) : "";
    const profile = () =>
      db
        .prepare(
          `
        SELECT ${profileColumns} FROM sessions
        JOIN accounts ON accounts.id = sessions.account_id
        WHERE token_hash = ? AND expires_at > ?
      `,
        )
        .get(tokenHash, now);

    if (action === "session") return { profile: readProfile(profile()) };
    if (action === "logout") {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
      setSession(headers, "", 0);
      return {};
    }
    if (["profile", "game", "tutorial", "unplaced"].includes(action)) {
      const current = profile();
      if (!current) throw new AccountError(401, "Войдите ещё раз.");
      const id = String(current.id);
      if (action === "unplaced") {
        const input = unplacedRequest(body.values, id);
        if (!input)
          return (
            db
              .prepare(
                "SELECT revision, payload FROM unplaced_tasks WHERE account_id=?",
              )
              .get(id) ?? emptyPlan
          );
        const { revision, payload } = input;
        const result =
          revision === 0
            ? db
                .prepare(
                  "INSERT INTO unplaced_tasks VALUES (?,1,?) ON CONFLICT DO NOTHING",
                )
                .run(id, payload)
            : db
                .prepare(
                  "UPDATE unplaced_tasks SET revision=revision+1, payload=? WHERE account_id=? AND revision=?",
                )
                .run(payload, id, revision);
        if (!result.changes) throw stalePlan();
        return { revision: revision + 1 };
      }
      if (action === "game") return localGame(db, id, body.values, now);
      if (action === "tutorial") {
        db.prepare("UPDATE accounts SET tutorial=? WHERE id=?").run(
          tutorialStep(field, id),
          id,
        );
        return {};
      }
      const { display_name, avatar, planning_areas } = profileFields(body, id);
      return {
        profile: readProfile(
          db
            .prepare(
              `
          UPDATE accounts SET display_name = ?, avatar = ?, planning_areas = ?
          WHERE id = ? RETURNING ${profileColumns}
        `,
            )
            .get(display_name, avatar, JSON.stringify(planning_areas), id),
        ),
      };
    }

    const { handle, password } = loginFields(field);
    const normalized = handle.toLowerCase();
    if (action === "register") {
      validateRegistration(password, field("repeat"));
      const id = randomUUID();
      const salt = randomBytes(16);
      const inserted = db
        .prepare(
          `
        INSERT INTO accounts (id, login, normalized_login, password_salt, password_hash, display_name)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (normalized_login) DO NOTHING
      `,
        )
        .run(
          id,
          handle,
          normalized,
          salt,
          scryptSync(password, salt, 64),
          handle,
        );
      if (!inserted.changes)
        throw new AccountError(409, "Этот логин уже занят.");
      startSession(headers, id, now);
      return {};
    }

    if (!password) throw new AccountError(400, "Введите пароль.");
    const ip = request.headers.get("cf-connecting-ip") ?? "loopback";
    const cutoff = now - loginWindow;
    db.prepare("DELETE FROM login_attempts WHERE attempted_at <= ?").run(
      cutoff,
    );
    const attempt = db
      .prepare(
        `
      INSERT INTO login_attempts (login, ip, attempted_at)
      SELECT ?, ?, ?
      WHERE (SELECT count(*) FROM login_attempts WHERE login = ? AND attempted_at > ?) < 5
        AND (SELECT count(*) FROM login_attempts WHERE ip = ? AND attempted_at > ?) < 25
    `,
      )
      .run(normalized, ip, now, normalized, cutoff, ip, cutoff);
    if (!attempt.changes) throw new AccountError(429, limited);
    const account = db
      .prepare(
        `
      SELECT id, password_salt, password_hash FROM accounts WHERE normalized_login = ?
    `,
      )
      .get(normalized);
    const salt = account?.password_salt as Uint8Array | undefined;
    const expected = account?.password_hash as Uint8Array | undefined;
    const hash = scryptSync(password, salt ?? Buffer.alloc(16), 64);
    if (!account || !expected || !timingSafeEqual(hash, expected))
      throw new AccountError(401, invalidLogin);

    db.prepare("DELETE FROM login_attempts WHERE rowid = ?").run(
      attempt.lastInsertRowid,
    );
    startSession(headers, String(account.id), now);
    return {};
  }

  return {
    close: () => db.close(),
    respond: (request: Request, action: string) =>
      accountResponse((headers) => handle(request, action, headers)),
  };
}
