import type { GameRound } from "../types/game";
import type { GamePauseReason, LoggedRound } from "../types/gameLog";
import { saveGameLogEntry } from "./gameLogStore";

export function toLoggedRound(round: GameRound): LoggedRound {
  return {
    artist: round.currentSong.artist,
    playerId: round.currentPlayer.id,
    roundNumber: round.roundNumber,
    title: round.currentSong.title,
    youtubeId: round.currentSong.youtubeId,
  };
}

export function logGamePause(
  round: GameRound,
  phase: string,
  reason: GamePauseReason,
): void {
  saveGameLogEntry({
    createdAt: new Date().toISOString(),
    kind: "game_paused",
    phase,
    reason,
    round: toLoggedRound(round),
  });
}

export function logGameResume(round: GameRound, phase: string): void {
  saveGameLogEntry({
    createdAt: new Date().toISOString(),
    kind: "game_resumed",
    phase,
    round: toLoggedRound(round),
  });
}
