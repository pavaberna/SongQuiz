import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

import { getCurrentUserStorageKey } from "../lib/requestContext";
import { getCoreTitle, getMainArtist } from "../utils/trackIdentity";
import type {
  GeneratedSong,
  PlayedSongHistoryEntry,
  SongHistoryFile,
} from "../types/song";

const MAX_SONG_HISTORY_ENTRIES = 500;

export type SongReference = Pick<GeneratedSong, "artist" | "title"> & {
  youtubeId?: string | null;
};

function getSongHistoryPaths(): {
  songHistoryPath: string;
  userRuntimeDir: string;
} {
  const userRuntimeDir = path.join(
    process.cwd(),
    "runtime",
    "users",
    getCurrentUserStorageKey(),
  );

  return {
    songHistoryPath: path.join(userRuntimeDir, "song-history.json"),
    userRuntimeDir,
  };
}

export async function readSongHistory(): Promise<PlayedSongHistoryEntry[]> {
  const { songHistoryPath } = getSongHistoryPaths();

  try {
    const content = await readFile(songHistoryPath, "utf-8");
    const parsedContent = JSON.parse(content) as SongHistoryFile;

    return Array.isArray(parsedContent.songs) ? parsedContent.songs : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

export async function addSongToHistory(song: SongReference): Promise<void> {
  const { songHistoryPath, userRuntimeDir } = getSongHistoryPaths();
  const history = await readSongHistory();
  const entry: PlayedSongHistoryEntry = {
    artist: song.artist,
    title: song.title,
    youtubeId: song.youtubeId ?? null,
    playedAt: new Date().toISOString(),
  };
  const updatedSongs = [
    ...history.filter(
      (historySong) => !songsHaveSameIdentity(historySong, song),
    ),
    entry,
  ].slice(-MAX_SONG_HISTORY_ENTRIES);
  const fileContent: SongHistoryFile = {
    updatedAt: entry.playedAt,
    songs: updatedSongs,
  };

  await mkdir(userRuntimeDir, { recursive: true });
  await writeFile(
    songHistoryPath,
    JSON.stringify(fileContent, null, 2),
    "utf-8",
  );
}

export function getUniqueSongs<T extends SongReference>(songs: T[]): T[] {
  const uniqueSongs: T[] = [];
  const seenKeys = new Set<string>();

  for (const song of songs) {
    const keys = getSongLookupKeys(song);

    if (!keys.some((key) => seenKeys.has(key))) {
      uniqueSongs.push(song);
      keys.forEach((key) => seenKeys.add(key));
    }
  }

  return uniqueSongs;
}

export function partitionSongsByHistory<T extends SongReference>(
  songs: T[],
  history: SongReference[],
): { freshSongs: T[]; recentSongs: T[] } {
  const freshSongs: T[] = [];
  const recentSongs: { historyIndex: number; song: T }[] = [];
  const historyIndexes = new Map<string, number>();

  history.forEach((historySong, index) => {
    for (const key of getSongLookupKeys(historySong)) {
      if (!historyIndexes.has(key)) {
        historyIndexes.set(key, index);
      }
    }
  });

  for (const song of songs) {
    const historyIndex = Math.min(
      ...getSongLookupKeys(song).map(
        (key) => historyIndexes.get(key) ?? Infinity,
      ),
    );

    if (historyIndex === Infinity) {
      freshSongs.push(song);
      continue;
    }

    recentSongs.push({ historyIndex, song });
  }

  recentSongs.sort(
    (firstSong, secondSong) => firstSong.historyIndex - secondSong.historyIndex,
  );

  return {
    freshSongs,
    recentSongs: recentSongs.map(({ song }) => song),
  };
}

export function songsHaveSameIdentity(
  firstSong: SongReference,
  secondSong: SongReference,
): boolean {
  if (
    firstSong.youtubeId &&
    secondSong.youtubeId &&
    firstSong.youtubeId === secondSong.youtubeId
  ) {
    return true;
  }

  return getSongIdentityKey(firstSong) === getSongIdentityKey(secondSong);
}

function getSongLookupKeys(song: SongReference): string[] {
  const identityKey = `song:${getSongIdentityKey(song)}`;

  return song.youtubeId
    ? [`video:${song.youtubeId}`, identityKey]
    : [identityKey];
}

function getSongIdentityKey(song: SongReference): string {
  return `${getMainArtist(song.artist)} | ${getCoreTitle(song.title)}`;
}
