import { ApiError } from "../../api/apiError";
import { prepareGameSession } from "../../api/gameApi";
import { setCurrentGameId } from "../../api/gameIdentity";
import { withConnectionRetry } from "../../api/withConnectionRetry";
import { createRequestId } from "../../utils/createRequestId";
import type { PreparedGameSession } from "../../types/game";

const ENRICHMENT_LIMIT = 10;
const MAX_PREPARATION_STEPS = 20;

export async function prepareGame(
  signal?: AbortSignal,
  onReconnectingChange?: (isReconnecting: boolean) => void,
): Promise<PreparedGameSession> {
  for (let step = 0; step < MAX_PREPARATION_STEPS; step++) {
    const requestId = createRequestId();
    const result = await withConnectionRetry(
      () => prepareGameSession(ENRICHMENT_LIMIT, requestId, signal),
      { onReconnectingChange, signal },
    );

    if (result.ready) {
      setCurrentGameId(result.session.id);
      return result.session;
    }

    if (!result.canContinue) {
      throw new ApiError(
        result.failureReason ?? "not_enough_songs",
        `Not enough playable songs were found (${result.readiness.playableSongCount}/${result.readiness.targetSongCount}).`,
      );
    }
  }

  throw new ApiError(
    "not_enough_songs",
    "Not enough playable songs were found.",
  );
}
