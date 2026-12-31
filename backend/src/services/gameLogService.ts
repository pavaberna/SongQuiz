import { gamePauseReasons, type GameLogEntry } from "../types/gameLog";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasCommonFields(entry: Record<string, unknown>): boolean {
  return (
    typeof entry.createdAt === "string" &&
    typeof entry.kind === "string"
  );
}

function isSetupTranscript(entry: Record<string, unknown>): boolean {
  return (
    entry.kind === "setup_transcript" &&
    typeof entry.accepted === "boolean" &&
    (entry.context === "player_count" ||
      entry.context === "decade" ||
      entry.context === "genre" ||
      entry.context === "artist" ||
      entry.context === "confirmation") &&
    (entry.parsedValue === null ||
      typeof entry.parsedValue === "number" ||
      typeof entry.parsedValue === "string") &&
    typeof entry.transcript === "string"
  );
}

function isReplayDecision(entry: Record<string, unknown>): boolean {
  return (
    entry.kind === "replay_decision" &&
    typeof entry.accepted === "boolean" &&
    (entry.decision === null ||
      entry.decision === "replay" ||
      entry.decision === "end") &&
    typeof entry.transcript === "string"
  );
}

function isLoggedRound(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value.roundNumber === "number" &&
    typeof value.playerId === "number" &&
    typeof value.artist === "string" &&
    typeof value.title === "string" &&
    (value.youtubeId === null || typeof value.youtubeId === "string")
  );
}

function isPauseOrResume(entry: Record<string, unknown>): boolean {
  return (
    (entry.kind === "game_resumed" ||
      (entry.kind === "game_paused" &&
        gamePauseReasons.some((reason) => reason === entry.reason))) &&
    typeof entry.phase === "string" &&
    isLoggedRound(entry.round)
  );
}

function isFrontendError(entry: Record<string, unknown>): boolean {
  return (
    entry.kind === "error" &&
    typeof entry.message === "string" &&
    entry.message.length > 0 &&
    typeof entry.source === "string" &&
    entry.source.length > 0 &&
    (entry.componentStack === undefined ||
      typeof entry.componentStack === "string") &&
    (entry.appVersion === undefined || typeof entry.appVersion === "string") &&
    (entry.phase === undefined || typeof entry.phase === "string") &&
    (entry.round === undefined || isLoggedRound(entry.round)) &&
    (entry.stack === undefined || typeof entry.stack === "string") &&
    (entry.userAgent === undefined || typeof entry.userAgent === "string")
  );
}

export function isGameLogEntry(value: unknown): value is GameLogEntry {
  if (!isObject(value) || !hasCommonFields(value)) {
    return false;
  }

  return (
    isSetupTranscript(value) ||
    isReplayDecision(value) ||
    isFrontendError(value) ||
    isPauseOrResume(value)
  );
}
