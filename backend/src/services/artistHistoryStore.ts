import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

import { getCurrentUserStorageKey } from "../lib/requestContext";
import type { StoredSong } from "../types/song";
import { getCoreTitle } from "../utils/trackIdentity";

type ArtistHistoryFile = {
  updatedAt: string;
  artists: Record<string, { playedTitles: string[] }>;
};

function getArtistHistoryPaths(): { filePath: string; userRuntimeDir: string } {
  const userRuntimeDir = path.join(
    process.cwd(),
    "runtime",
    "users",
    getCurrentUserStorageKey(),
  );

  return {
    filePath: path.join(userRuntimeDir, "artist-history.json"),
    userRuntimeDir,
  };
}

async function readArtistHistory(): Promise<ArtistHistoryFile> {
  try {
    const content = await readFile(getArtistHistoryPaths().filePath, "utf-8");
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

async function saveArtistHistory(history: ArtistHistoryFile): Promise<void> {
  const { filePath, userRuntimeDir } = getArtistHistoryPaths();

  history.updatedAt = new Date().toISOString();
  await mkdir(userRuntimeDir, { recursive: true });
  await writeFile(filePath, JSON.stringify(history, null, 2), "utf-8");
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
  const history = await readArtistHistory();
  const playedTitles = history.artists[artistKey]?.playedTitles ?? [];
  const titleKeys = [song.title, song.requestedTitle ?? song.title].map(
    getArtistTitleKey,
  );

  history.artists[artistKey] = {
    playedTitles: [...new Set([...playedTitles, ...titleKeys])],
  };
  await saveArtistHistory(history);
}

export async function resetPlayedArtistTitles(artistKey: string): Promise<void> {
  const history = await readArtistHistory();

  history.artists[artistKey] = { playedTitles: [] };
  await saveArtistHistory(history);
}
