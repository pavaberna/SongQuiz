import { readFile, rm } from "fs/promises";
import path from "path";

import {
  getCurrentUserStorageKey,
  hasCurrentUserContext,
} from "../lib/requestContext";
import { writeFileSafely } from "../lib/writeFileSafely";
import type { GameLogEntry, GameLogEvent } from "../types/gameLog";

const MAX_GAME_LOG_ENTRIES = 3000;
const pendingWrites = new Map<string, Promise<void>>();
const validStorageKeyCharacters = "0123456789abcdef";

function isValidUserStorageKey(userStorageKey: string): boolean {
  return (
    userStorageKey.length === 64 &&
    [...userStorageKey].every((character) =>
      validStorageKeyCharacters.includes(character),
    )
  );
}

function getGameLogPathForUser(userStorageKey: string): string {
  if (!isValidUserStorageKey(userStorageKey)) {
    throw new Error("The user storage key is invalid.");
  }

  return path.join(
    process.cwd(),
    "runtime",
    "users",
    userStorageKey,
    "test-log.json",
  );
}

function getGameLogPath(): string {
  return getGameLogPathForUser(getCurrentUserStorageKey());
}

async function readGameLogFile(gameLogPath: string): Promise<GameLogEntry[]> {
  try {
    const content = await readFile(gameLogPath, "utf-8");
    const parsedContent: unknown = JSON.parse(content);

    return Array.isArray(parsedContent)
      ? (parsedContent as GameLogEntry[])
      : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

function enqueueWrite(
  gameLogPath: string,
  operation: () => Promise<void>,
): Promise<void> {
  const previousWrite = pendingWrites.get(gameLogPath) ?? Promise.resolve();
  const currentWrite = previousWrite.catch(() => undefined).then(operation);

  pendingWrites.set(gameLogPath, currentWrite);
  void currentWrite.then(
    () => {
      if (pendingWrites.get(gameLogPath) === currentWrite) {
        pendingWrites.delete(gameLogPath);
      }
    },
    () => {
      if (pendingWrites.get(gameLogPath) === currentWrite) {
        pendingWrites.delete(gameLogPath);
      }
    },
  );

  return currentWrite;
}

export async function appendGameLogEntry(
  entry: GameLogEntry,
): Promise<void> {
  const gameLogPath = getGameLogPath();

  await enqueueWrite(gameLogPath, async () => {
    const currentLog = await readGameLogFile(gameLogPath);
    const updatedLog = [...currentLog, entry].slice(-MAX_GAME_LOG_ENTRIES);

    await writeFileSafely(gameLogPath, JSON.stringify(updatedLog, null, 2));
  });
}

export async function logGameEvent(event: GameLogEvent): Promise<void> {
  if (!hasCurrentUserContext()) {
    return;
  }

  try {
    await appendGameLogEntry({
      createdAt: new Date().toISOString(),
      ...event,
    } as GameLogEntry);
  } catch (error) {
    console.warn(
      `Game log write failed for ${event.kind}: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  }
}

export async function readGameLog(): Promise<GameLogEntry[]> {
  return readGameLogForUser(getCurrentUserStorageKey());
}

export async function readGameLogForUser(
  userStorageKey: string,
): Promise<GameLogEntry[]> {
  const gameLogPath = getGameLogPathForUser(userStorageKey);
  const pendingWrite = pendingWrites.get(gameLogPath);

  if (pendingWrite) {
    await pendingWrite;
  }

  return readGameLogFile(gameLogPath);
}

export async function clearGameLog(): Promise<void> {
  return clearGameLogForUser(getCurrentUserStorageKey());
}

export async function clearGameLogForUser(
  userStorageKey: string,
): Promise<void> {
  const gameLogPath = getGameLogPathForUser(userStorageKey);

  await enqueueWrite(gameLogPath, () => rm(gameLogPath, { force: true }));
}
