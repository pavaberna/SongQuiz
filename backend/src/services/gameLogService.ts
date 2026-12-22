import type { GameLogEntry } from "../types/gameLog";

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

// Answers are logged by the backend (submitAnswer), not posted here.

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

function isFrontendError(entry: Record<string, unknown>): boolean {
  return (
    entry.kind === "error" &&
    typeof entry.message === "string" &&
    entry.message.length > 0 &&
    typeof entry.source === "string" &&
    entry.source.length > 0 &&
    (entry.componentStack === undefined ||
      typeof entry.componentStack === "string") &&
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
    isFrontendError(value)
  );
}
