import type {
  AdminErrorEntry,
  ErrorLogEntry,
  GameLogEntry,
} from "../types/gameLog";
import { readGameLogForUser } from "./gameLogStore";
import { readUserProfiles } from "./userProfileStore";

const MAX_LISTED_ERRORS = 50;
const MAX_MESSAGE_LENGTH = 1000;
const SAME_ERROR_WINDOW_MS = 10000;
const NO_GAME_MESSAGE = "There is no current game session.";

function isSameError(first: ErrorLogEntry, second: ErrorLogEntry): boolean {
  return (
    first.message === second.message &&
    (first.source === "backend_api") !== (second.source === "backend_api") &&
    Math.abs(Date.parse(first.createdAt) - Date.parse(second.createdAt)) <=
      SAME_ERROR_WINDOW_MS
  );
}

function collectErrors(entries: GameLogEntry[]): ErrorLogEntry[] {
  const errors: ErrorLogEntry[] = [];

  for (const entry of entries) {
    if (entry.kind !== "error" || entry.message === NO_GAME_MESSAGE) {
      continue;
    }

    const previous = errors.at(-1);

    if (previous && isSameError(previous, entry)) {
      errors[errors.length - 1] =
        entry.source === "backend_api"
          ? { ...entry, ...previous }
          : { ...previous, ...entry };
    } else {
      errors.push(entry);
    }
  }

  return errors;
}

export async function getRecentErrors(): Promise<AdminErrorEntry[]> {
  const profiles = await readUserProfiles();
  const errorsByPlayer = await Promise.all(
    profiles.map(async (profile) => {
      const entries = await readGameLogForUser(profile.userStorageKey);

      return collectErrors(entries).map(
        (error): AdminErrorEntry => ({
          appVersion: error.appVersion,
          createdAt: error.createdAt,
          message: error.message.slice(0, MAX_MESSAGE_LENGTH),
          path: error.path?.split("?")[0],
          phase: error.phase,
          player: profile.name ?? profile.email,
          round: error.round,
          source: error.source,
          statusCode: error.statusCode,
          userAgent: error.userAgent,
        }),
      );
    }),
  );

  return errorsByPlayer
    .flat()
    .sort(
      (first, second) =>
        Date.parse(second.createdAt) - Date.parse(first.createdAt),
    )
    .slice(0, MAX_LISTED_ERRORS);
}
