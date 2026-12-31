import {
  CLIP_EARLIEST_START_RATIO,
  CLIP_EARLIEST_START_SECONDS,
  CLIP_LATEST_START_RATIO,
} from "../config/songRules";
import type { GameSession } from "../types/game";

export function getNextRoundNumber(
  session: Pick<GameSession, "players" | "rounds">,
): number {
  if (session.players.length === 0) {
    throw new Error("Cannot calculate a round without players.");
  }

  const completedTurns = session.rounds?.length ?? 0;

  return Math.floor(completedTurns / session.players.length) + 1;
}

export function calculateStartOffset(durationSeconds: number): number {
  const minStartOffset = Math.max(
    CLIP_EARLIEST_START_SECONDS,
    Math.ceil(durationSeconds * CLIP_EARLIEST_START_RATIO),
  );
  const maxStartOffset = Math.floor(durationSeconds * CLIP_LATEST_START_RATIO);

  if (maxStartOffset < minStartOffset) {
    throw new Error(
      `Cannot calculate start offset for duration ${durationSeconds}.`,
    );
  }

  return Math.floor(
    minStartOffset + Math.random() * (maxStartOffset - minStartOffset + 1),
  );
}
