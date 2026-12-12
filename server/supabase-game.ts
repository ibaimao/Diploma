import type { SupabaseClient } from "@supabase/supabase-js";
import { AccountError } from "./account-http.ts";
import { applyGame, gameCommand, type Snapshot } from "./game.ts";

export async function cloudGame(
  service: SupabaseClient,
  owner: string,
  body: Record<string, unknown>,
) {
  const command = gameCommand(owner, body);
  const task = command.action.type === "create" ? command.action.task : null;
  // A concurrent tab may have bought an item or recorded the same creation.
  // Re-evaluate the command on a fresh snapshot after a version conflict.
  for (let attempt = 0; attempt < 5; attempt++) {
    const snapshot = await service.rpc("game_read", {
      p_user: owner,
      p_task: task,
    });
    if (snapshot.error) throw snapshot.error;
    const { view, changes } = applyGame(
      snapshot.data as Snapshot,
      command,
      Date.now(),
    );
    if (!changes) return view;
    const saved = await service.rpc("game_commit", {
      p_user: owner,
      p_changes: changes,
    });
    if (saved.error) throw saved.error;
    if (saved.data) return view;
  }
  throw new AccountError(409, "Баланс обновился. Повторите действие.");
}
