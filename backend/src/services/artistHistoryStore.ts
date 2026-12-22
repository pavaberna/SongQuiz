import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

import { getCurrentUserStorageKey } from "../lib/requestContext";
import { getCoreTitle } from "../utils/trackIdentity";

/**
 * Per user and artist: the titles already played in the artist mode. Games
 * take songs the player has not heard yet, and the list starts over only
 * when every song of the artist has been played.
 */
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

export async function readPlayedArtistTitles(
  artistKey: string,
): Promise<Set<string>> {
  const history = await readArtistHistory();

  return new Set(history.artists[artistKey]?.playedTitles ?? []);
}

export async function addPlayedArtistTitle(
  artistKey: string,
  title: string,
): Promise<void> {
  const history = await readArtistHistory();
  const playedTitles = history.artists[artistKey]?.playedTitles ?? [];
  const titleKey = getArtistTitleKey(title);

  if (!playedTitles.includes(titleKey)) {
    history.artists[artistKey] = { playedTitles: [...playedTitles, titleKey] };
    await saveArtistHistory(history);
  }
}

/** Every song of the artist was played: start over. */
export async function resetPlayedArtistTitles(artistKey: string): Promise<void> {
  const history = await readArtistHistory();

  history.artists[artistKey] = { playedTitles: [] };
  await saveArtistHistory(history);
}
