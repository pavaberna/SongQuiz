import { prepareGameSession } from "../../api/gameApi";
import type { PreparedGameSession } from "../../types/game";

const ENRICHMENT_LIMIT = 10;
// Safety cap: the backend runs a bounded number of steps (YouTube lookups,
// two Gemini refills, the database), so this is only hit by a bug.
const MAX_PREPARATION_STEPS = 20;

export async function prepareGame(
  signal?: AbortSignal,
): Promise<PreparedGameSession> {
  for (let step = 0; step < MAX_PREPARATION_STEPS; step++) {
    const result = await prepareGameSession(ENRICHMENT_LIMIT, signal);

    if (result.ready) {
      return result.session;
    }

    if (!result.canContinue) {
      break;
    }
  }

  throw new Error("Not enough playable songs were found.");
}
