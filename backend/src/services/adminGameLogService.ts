import type { GameLogEntry, GameLogUserSummary } from "../types/gameLog";
import { readGameLogForUser } from "./gameLogStore";
import { readUserProfiles } from "./userProfileStore";

const finishedReasons = new Set(["all_songs_played", "no_songs_left"]);

function summarizeGames(entries: GameLogEntry[]) {
  const startedGameIds = new Set<string>();
  const finishedGameIds = new Set<string>();
  let lastPlayedAt: string | null = null;

  for (const entry of entries) {
    if (entry.kind === "game_start") {
      startedGameIds.add(entry.gameId);
      lastPlayedAt = entry.createdAt;
    } else if (entry.kind === "round_start") {
      lastPlayedAt = entry.createdAt;
    } else if (
      entry.kind === "game_end" &&
      finishedReasons.has(entry.reason) &&
      startedGameIds.has(entry.gameId)
    ) {
      finishedGameIds.add(entry.gameId);
    }
  }

  return {
    gamesFinished: finishedGameIds.size,
    gamesStarted: startedGameIds.size,
    lastPlayedAt,
  };
}

export async function getGameLogUserSummaries(): Promise<
  GameLogUserSummary[]
> {
  const profiles = await readUserProfiles();
  const summaries = await Promise.all(
    profiles.map(async (profile): Promise<GameLogUserSummary> => {
      const entries = await readGameLogForUser(profile.userStorageKey);

      return {
        ...summarizeGames(entries),
        email: profile.email,
        entryCount: entries.length,
        name: profile.name,
        userStorageKey: profile.userStorageKey,
      };
    }),
  );

  return summaries.sort(
    (first, second) =>
      (second.lastPlayedAt ?? "").localeCompare(first.lastPlayedAt ?? "") ||
      first.email.localeCompare(second.email),
  );
}
