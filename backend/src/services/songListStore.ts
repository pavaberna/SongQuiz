import { readFile } from "fs/promises";
import path from "path";
import {
  assertCurrentGameVersion,
  getCurrentUserStorageKey,
} from "../lib/requestContext";
import { runInUserQueue } from "../lib/userFileQueue";
import { writeFileSafely } from "../lib/writeFileSafely";
import type {
  CurrentSongListFile,
  GeneratedSong,
  GenerateSongListParams,
} from "../types/song";

function getCurrentSongListPath(): string {
  return path.join(
    process.cwd(),
    "runtime",
    "users",
    getCurrentUserStorageKey(),
    "current-song-list.json",
  );
}

export async function saveCurrentSongList(
  request: GenerateSongListParams,
  songs: GeneratedSong[],
): Promise<CurrentSongListFile> {
  return saveCurrentSongListFile({
    generatedAt: new Date().toISOString(),
    targetSongCount: request.players * request.songsPerPlayer,
    generatedSongCount: songs.length,
    request,
    songs: songs.map((song) => ({
      ...song,
      youtubeId: null,
      duration: null,
      viewCount: null,
    })),
  });
}

export async function readCurrentSongList(): Promise<CurrentSongListFile> {
  const currentSongListPath = getCurrentSongListPath();
  const fileContent = await readFile(currentSongListPath, "utf-8");

  assertCurrentGameVersion();

  return JSON.parse(fileContent) as CurrentSongListFile;
}

export async function readCurrentSongListIfExists(): Promise<CurrentSongListFile | null> {
  try {
    return await readCurrentSongList();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

export async function saveCurrentSongListFile(
  fileContent: CurrentSongListFile,
): Promise<CurrentSongListFile> {
  const currentSongListPath = getCurrentSongListPath();
  const serializedContent = JSON.stringify(fileContent, null, 2);

  await runInUserQueue(async () => {
    assertCurrentGameVersion();
    await writeFileSafely(currentSongListPath, serializedContent);
  });

  return fileContent;
}
