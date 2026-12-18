import type { DatabaseSync } from "node:sqlite";
import { localGame } from "./sqlite-game.ts";
import {
  changePlan,
  emptyPlan,
  verifyOwner,
  view,
  type PlanRow,
} from "./plan.ts";

export function initPlans(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_plans (
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL CHECK(revision>0), last_write TEXT, state TEXT NOT NULL CHECK(json_valid(state))
    );
    CREATE TABLE IF NOT EXISTS pomodoro_log (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      run TEXT NOT NULL, sequence INTEGER NOT NULL, task_id TEXT,phase TEXT NOT NULL,round INTEGER NOT NULL,
      start_ms INTEGER NOT NULL,end_ms INTEGER NOT NULL CHECK(end_ms>start_ms),finished INTEGER NOT NULL,
      PRIMARY KEY(account_id,run,sequence,start_ms)
    );
    CREATE INDEX IF NOT EXISTS pomodoro_history ON pomodoro_log(account_id,start_ms DESC);
    INSERT OR IGNORE INTO account_plans (account_id,revision,state)
      SELECT u.account_id,u.revision,json_object('tasks',json(u.payload),'events',json_array(),
        'timer',null,'minutes',null,'removedTasks',json_array(),'removedEvents',json_array(),
        'lesson',json_object('step',a.tutorial,'examples',null))
      FROM unplaced_tasks u JOIN accounts a ON u.account_id=a.id;
  `);
}

export function localPlan(
  db: DatabaseSync,
  owner: string,
  body: Record<string, unknown>,
  now: number,
) {
  verifyOwner(body, owner);
  if (body.history === true) {
    const before = Number.isSafeInteger(body.before)
      ? Number(body.before)
      : Number.MAX_SAFE_INTEGER;
    return {
      history: db
        .prepare(
          "SELECT run,sequence,task_id,phase,round,start_ms,end_ms,finished FROM pomodoro_log WHERE account_id=? AND start_ms<? ORDER BY start_ms DESC LIMIT 500",
        )
        .all(owner, before)
        .map((h) => ({ ...h, finished: !!h.finished })),
    };
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    const saved = db
      .prepare("SELECT * FROM account_plans WHERE account_id=?")
      .get(owner);
    const row: PlanRow = saved
      ? {
          revision: Number(saved.revision),
          lastWrite: saved.last_write as string,
          state: JSON.parse(String(saved.state)),
        }
      : {
          revision: 0,
          state: emptyPlan(
            String(
              db.prepare("SELECT tutorial FROM accounts WHERE id=?").get(owner)!
                .tutorial,
            ),
          ),
        };
    if (!("patch" in body) || (body.write && row.lastWrite === body.write)) {
      db.exec("COMMIT");
      return view(row, now);
    }
    const change = changePlan(row, body, now);
    const { state, lastWrite, revision } = change.row;
    db.prepare(
      `INSERT INTO account_plans VALUES (?,?,?,?) ON CONFLICT(account_id)
      DO UPDATE SET revision=excluded.revision,last_write=excluded.last_write,state=excluded.state`,
    ).run(owner, revision, lastWrite, JSON.stringify(state));
    db.prepare("UPDATE accounts SET tutorial=? WHERE id=? AND tutorial<>?").run(
      state.lesson.step,
      owner,
      state.lesson.step,
    );
    for (const entry of change.segments) {
      db.prepare("INSERT INTO pomodoro_log VALUES (?,?,?,?,?,?,?,?,?)").run(
        owner,
        entry.run,
        entry.sequence,
        entry.taskId,
        entry.phase,
        entry.round,
        entry.start,
        entry.end,
        +entry.finished,
      );
    }
    for (const action of change.actions)
      localGame(
        db,
        owner,
        { id: owner, zone: body.zone, ...action },
        now,
        true,
      );
    db.exec("COMMIT");
    return view(change.row, now);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
