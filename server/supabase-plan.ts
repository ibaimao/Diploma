import type { SupabaseClient } from "@supabase/supabase-js";
import {
  changePlan,
  emptyPlan,
  stalePlan,
  verifyOwner,
  view,
  type PlanRow,
} from "./plan.ts";
import {
  applyGame,
  gameCommand,
  creationKey,
  type Changes,
  type Snapshot,
} from "./game.ts";
import { AccountError } from "./account-http.ts";

export async function cloudPlan(
  service: SupabaseClient,
  owner: string,
  body: Record<string, unknown>,
) {
  verifyOwner(body, owner);
  if (body.history === true) {
    const history = await service.rpc("plan_history", {
      p_user: owner,
      p_before: Number.isSafeInteger(body.before)
        ? body.before
        : Number.MAX_SAFE_INTEGER,
    });
    if (history.error) throw history.error;
    return { history: history.data };
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await service.rpc("plan_read", { p_user: owner });
    if (current.error) throw current.error;
    const row: PlanRow = {
      ...current.data,
      state: current.data.state ?? emptyPlan(current.data.step),
    };
    const now = Date.now();
    if (!("patch" in body) || (body.write && row.lastWrite === body.write))
      return view(row, now);
    const change = changePlan(row, body, now);
    const games: Changes[] = [];
    if (change.actions.length) {
      const snapshot = await service.rpc("game_read", {
        p_user: owner,
        p_task: creationKey(change.actions[0]),
      });
      if (snapshot.error) throw snapshot.error;
      const game: Snapshot = snapshot.data;
      for (const action of change.actions) {
        const { changes } = applyGame(
          game,
          gameCommand(owner, { id: owner, zone: body.zone, ...action }),
          now,
        );
        if (changes) {
          games.push(structuredClone(changes));
          game.wallet.version++;
        }
        game.counted = false;
      }
    }
    const result = await service.rpc("plan_commit", {
      p_user: owner,
      p_revision: row.revision,
      p_write: change.row.lastWrite,
      p_state: change.row.state,
      p_segments: change.segments,
      p_games: games,
    });
    if (result.error?.code === "40001") continue;
    if (result.error) throw result.error;
    if (!result.data) throw stalePlan();
    return view(change.row, now);
  }
  throw new AccountError(409, "Баланс обновился. Повторите действие.");
}
