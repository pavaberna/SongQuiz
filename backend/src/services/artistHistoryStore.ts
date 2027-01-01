import { readFile } from "fs/promises";
import path from "path";

import { getCurrentUserStorageKey } from "../lib/requestContext";
import { runInUserQueue } from "../lib/userFileQueue";
import { writeFileSafely } from "../lib/writeFileSafely";
import type { StoredSong } from "../types/song";
import { getCoreTitle } from "../utils/trackIdentity";

type ArtistHistoryFile = {
  updatedAt: string;
  artists: Record<string, { playedTitles: string[] }>;
};

function getArtistHistoryPath(): string {
  return path.join(
    process.cwd(),
    "runtime",
    "users",
    getCurrentUserStorageKey(),
    "artist-history.json",
  );
}

async function readArtistHistory(): Promise<ArtistHistoryFile> {
  try {
    const content = await readFile(getArtistHistoryPath(), "utf-8");
    const parsed = JSON.parse(content) as ArtistHistoryFile;

    return {
      updatedAt: parsed.updatedAt,
      artists: parsed.artists ?? {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { updatedAt: new Date().toISOString(), artists: {} };
    }

    throw error;
  }
}

async function changePlayedTitles(
  artistKey: string,
  change: (playedTitles: string[]) => string[],
): Promise<void> {
  await runInUserQueue(async () => {
    const history = await readArtistHistory();

    history.artists[artistKey] = {
      playedTitles: change(history.artists[artistKey]?.playedTitles ?? []),
    };
    history.updatedAt = new Date().toISOString();

    await writeFileSafely(
      getArtistHistoryPath(),
      JSON.stringify(history, null, 2),
    );
  });
}

export function getArtistTitleKey(title: string): string {
  return getCoreTitle(title);
}

export function partitionByPlayedTitles<T extends { title: string }>(
  songs: T[],
  playedTitles: Set<string>,
): { freshSongs: T[]; recentSongs: T[] } {
  const isPlayed = (song: T): boolean =>
    playedTitles.has(getArtistTitleKey(song.title));

  return {
    freshSongs: songs.filter((song) => !isPlayed(song)),
    recentSongs: songs.filter(isPlayed),
  };
}

export async function readPlayedArtistTitles(
  artistKey: string,
): Promise<Set<string>> {
  const history = await readArtistHistory();

  return new Set(history.artists[artistKey]?.playedTitles ?? []);
}

export async function addPlayedArtistSong(
  artistKey: string,
  song: Pick<StoredSong, "requestedTitle" | "title">,
): Promise<void> {
  const titleKeys = [song.title, song.requestedTitle ?? song.title].map(
    getArtistTitleKey,
  );

  await changePlayedTitles(artistKey, (playedTitles) => [
    ...new Set([...playedTitles, ...titleKeys]),
  ]);
}

export async function resetPlayedArtistTitles(artistKey: string): Promise<void> {
  await changePlayedTitles(artistKey, () => []);
}
