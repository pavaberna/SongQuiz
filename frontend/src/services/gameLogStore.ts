import { isConnectionError } from "../api/withConnectionRetry";
import { APP_VERSION } from "../config/appVersion";
import type {
  GameErrorDetails,
  GameLogEntry,
  GameLogUserSummary,
} from "../types/gameLog";
import {
  appendGameLogEntry,
  deleteGameLogForUser,
  fetchGameLogForUser,
  fetchGameLogUsers,
} from "../api/gameLogApi";

const MAX_UNSENT_ENTRIES = 50;
const unsentEntries: GameLogEntry[] = [];
let isSending = false;

export async function sendUnsentGameLogEntries(): Promise<void> {
  if (isSending) {
    return;
  }

  isSending = true;

  try {
    while (unsentEntries.length > 0) {
      const entry = unsentEntries[0];

      try {
        await appendGameLogEntry(entry);
      } catch (error) {
        console.error("Failed to save a test log entry.", error);

        if (isConnectionError(error)) {
          return;
        }
      }

      if (unsentEntries[0] === entry) {
        unsentEntries.shift();
      }
    }
  } finally {
    isSending = false;
  }
}

export function saveGameLogEntry(entry: GameLogEntry): void {
  unsentEntries.push(entry);

  if (unsentEntries.length > MAX_UNSENT_ENTRIES) {
    unsentEntries.shift();
  }

  void sendUnsentGameLogEntries();
}

export function saveGameError(
  error: unknown,
  source: string,
  details: GameErrorDetails = {},
): void {
  const message = error instanceof Error ? error.message : String(error);

  saveGameLogEntry({
    ...details,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    kind: "error",
    message,
    source,
    ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    userAgent: navigator.userAgent,
  });
}

export async function clearGameLog(userStorageKey: string): Promise<void> {
  await deleteGameLogForUser(userStorageKey);
}

export async function downloadGameLog(
  user: GameLogUserSummary,
): Promise<void> {
  const response = await fetchGameLogForUser(user.userStorageKey);
  const file = new Blob([JSON.stringify(response.entries, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");

  link.href = url;
  link.download = `song-quiz-log-${user.email}-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readGameLogUsers(): Promise<GameLogUserSummary[]> {
  return fetchGameLogUsers();
}
