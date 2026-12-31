import {
  CLIP_START_END_MARGIN_SECONDS,
  LONG_VIDEO_MIN_START_OFFSET_SECONDS,
  LONG_VIDEO_THRESHOLD_SECONDS,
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
  const minStartOffset =
    durationSeconds > LONG_VIDEO_THRESHOLD_SECONDS
      ? LONG_VIDEO_MIN_START_OFFSET_SECONDS
      : 0;

  const maxStartOffset = durationSeconds - CLIP_START_END_MARGIN_SECONDS;

  if (maxStartOffset < minStartOffset) {
    throw new Error(
      `Cannot calculate start offset for duration ${durationSeconds}.`,
    );
  }

  return Math.floor(
    minStartOffset + Math.random() * (maxStartOffset - minStartOffset + 1),
  );
}
