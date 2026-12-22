import { classifyGeminiError } from "../utils/appError";
import type { SongListRefillSource, StoredSong } from "../types/song";
import { hasPlayableYoutubeData } from "../utils/songValidation";
import { generateSongList } from "./geminiMusicCurator";
import {
  getUniqueSongs,
  readSongHistory,
  songsHaveSameIdentity,
} from "./songHistoryStore";
import { readCurrentSongList, saveCurrentSongListFile } from "./songListStore";

export type SongListRefillResult = {
  added: number;
  missing: number;
  source: SongListRefillSource;
};

/**
 * Asks Gemini for new songs when too few of the current list had a playable
 * YouTube video. Songs already in the list or recently played are excluded.
 * The attempt is counted even if generation fails, so preparation moves on
 * to the next source instead of looping.
 */
export async function refillCurrentSongList(
  source: SongListRefillSource,
): Promise<SongListRefillResult> {
  const songList = await readCurrentSongList();
  const playableSongCount = getUniqueSongs(
    songList.songs.filter(hasPlayableYoutubeData),
  ).length;
  const missing = Math.max(songList.targetSongCount - playableSongCount, 0);
  let newSongs: StoredSong[] = [];

  if (missing > 0) {
    try {
      const songHistory = await readSongHistory();
      const excludedSongs = getUniqueSongs([...songHistory, ...songList.songs]);
      const generatedSongs = await generateSongList(
        songList.request,
        excludedSongs,
        {
          targetSongCount: missing,
          useWebSearch: source === "web_search",
        },
      );

      newSongs = generatedSongs
        .filter(
          (song) =>
            !songList.songs.some((listSong) =>
              songsHaveSameIdentity(listSong, song),
            ),
        )
        .map((song) => ({
          ...song,
          youtubeId: null,
          duration: null,
          viewCount: null,
        }));
    } catch (error) {
      songList.geminiErrorCode = classifyGeminiError(error);
      console.warn(
        `Song list refill (${source}) failed: ${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}`,
      );
    }
  }

  songList.songs.push(...newSongs);
  songList.generatedSongCount = songList.songs.length;
  songList.refills = {
    ...songList.refills,
    [source]: (songList.refills?.[source] ?? 0) + 1,
  };

  await saveCurrentSongListFile(songList);

  console.log(
    `Song list refill (${source}) added ${newSongs.length} new songs for ${missing} missing playable songs.`,
  );

  return { added: newSongs.length, missing, source };
}
