import type { DatabaseSync } from "node:sqlite";
import {
  applyGame,
  emptyWallet,
  gameCommand,
  creationKey,
  type Snapshot,
  type Wallet,
} from "./game.ts";
import { seedGame, wardrobeSeed } from "./gameSeed.ts";

export function initGame(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    // Older catalogues have a CHECK constraint limited to the first three
    // metrics. Only the template table needs rebuilding, never a user's wallet.
    const previous = db
      .prepare("SELECT sql FROM sqlite_master WHERE name='game_quests'")
      .get();
    const upgrade = previous && !String(previous.sql).includes("'purchases'");
    if (upgrade) db.exec("ALTER TABLE game_quests RENAME TO previous_quests");
    db.exec(`
    CREATE TABLE IF NOT EXISTS game_quests(
      id TEXT PRIMARY KEY, period TEXT NOT NULL CHECK(period IN ('day','week')),
      metric TEXT NOT NULL CHECK(metric IN ('tasks','minutes','cycles','pomodoros','purchases')),
      title TEXT NOT NULL, target INTEGER NOT NULL CHECK(target>0),
      reward INTEGER NOT NULL CHECK(reward>0), position INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS game_items(
      id TEXT PRIMARY KEY, category TEXT NOT NULL CHECK(category IN ('coat','hat','neck','clothes','room')),
      name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0),
      art TEXT NOT NULL, position INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS game_wallets(
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      balance INTEGER NOT NULL CHECK(balance>=0),
      progress TEXT NOT NULL CHECK(json_valid(progress)),
      inventory TEXT NOT NULL CHECK(json_valid(inventory)),
      equipped TEXT NOT NULL CHECK(json_valid(equipped)),
      clock TEXT NOT NULL CHECK(json_valid(clock))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS game_operations(
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      operation_key TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount<>0),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(account_id,operation_key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS game_creations(
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL, PRIMARY KEY(account_id,task_id)
    ) STRICT;
  `);
    if (upgrade)
      db.exec(`
      INSERT INTO game_quests SELECT * FROM previous_quests;
      DROP TABLE previous_quests;
    `);
    db.exec(seedGame);
    if (
      !db
        .prepare("PRAGMA table_info(game_items)")
        .all()
        .some((col) => col.name === "retired")
    ) {
      db.exec(`
        ALTER TABLE game_items ADD COLUMN retired INTEGER NOT NULL DEFAULT 0 CHECK(retired IN (0,1));
        ALTER TABLE game_items ADD COLUMN is_bowl INTEGER NOT NULL DEFAULT 0 CHECK(is_bowl IN (0,1));
      `);
      db.exec(wardrobeSeed);
    }
    db.exec("UPDATE game_items SET retired=1 WHERE id='western' AND retired=0");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function walletFor(db: DatabaseSync, owner: string): Wallet {
  const row = db
    .prepare("SELECT * FROM game_wallets WHERE account_id=?")
    .get(owner);
  return row
    ? {
        version: 0,
        balance: Number(row.balance),
        progress: JSON.parse(String(row.progress)),
        inventory: JSON.parse(String(row.inventory)),
        equipped: JSON.parse(String(row.equipped)),
        clock: JSON.parse(String(row.clock)),
      }
    : emptyWallet();
}

export function localGame(
  db: DatabaseSync,
  owner: string,
  body: Record<string, unknown>,
  now: number,
  insidePlan = false,
) {
  const command = gameCommand(owner, body);
  const { action } = command;
  const key = creationKey(action);
  if (!insidePlan)
    db.exec(action.type === "state" ? "BEGIN" : "BEGIN IMMEDIATE");
  try {
    const snapshot: Snapshot = {
      wallet: walletFor(db, owner),
      quests: db
        .prepare(
          "SELECT id,period,metric,title,target,reward FROM game_quests ORDER BY position,id",
        )
        .all() as unknown as Snapshot["quests"],
      items: db
        .prepare(
          "SELECT id,category,name,price,art,retired,is_bowl FROM game_items ORDER BY position,id",
        )
        .all() as unknown as Snapshot["items"],
      counted:
        key !== null &&
        !!db
          .prepare(
            "SELECT 1 FROM game_creations WHERE account_id=? AND task_id=?",
          )
          .get(owner, key),
    };
    const { view, changes } = applyGame(snapshot, command, now);
    if (changes) {
      if (changes.task)
        db.prepare("INSERT INTO game_creations VALUES (?,?)").run(
          owner,
          changes.task,
        );
      for (const op of changes.operations) {
        db.prepare(
          "INSERT INTO game_operations (account_id,operation_key,amount) VALUES (?,?,?)",
        ).run(owner, op.key, op.amount);
      }
      const { balance, progress, inventory, equipped, clock } = changes.wallet;
      db.prepare(
        `INSERT INTO game_wallets(account_id,balance,progress,inventory,equipped,clock)
        VALUES (?,?,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET
          balance=excluded.balance,progress=excluded.progress,inventory=excluded.inventory,
          equipped=excluded.equipped,clock=excluded.clock`,
      ).run(
        owner,
        balance,
        JSON.stringify(progress),
        JSON.stringify(inventory),
        JSON.stringify(equipped),
        JSON.stringify(clock),
      );
    }
    if (!insidePlan) db.exec("COMMIT");
    return view;
  } catch (error) {
    if (!insidePlan) db.exec("ROLLBACK");
    throw error;
  }
}
