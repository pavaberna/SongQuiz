import type { Track } from "@prisma/client";
import { getYearRange } from "../utils/musicPeriod";

import type { CurrentSongListFile, StoredSong } from "../types/song";
import { hasPlayableYoutubeData } from "../utils/songValidation";
import {
  matchesEveryRequestedGenre,
  getRequestedGenres,
} from "./songGenreService";
import { orderByDifficulty } from "./songDifficultyService";
import { rankTiersByViews, shuffleSongs } from "./songDiversityService";
import {
  getUniqueSongs,
  partitionSongsByHistory,
  readSongHistory,
  songsHaveSameIdentity,
} from "./songHistoryStore";
import { readCurrentSongList, saveCurrentSongListFile } from "./songListStore";
import { findCachedTracksByYearRange } from "./trackRepository";
import { isYoutubeVideoEmbeddable } from "./youtubeService";
import {
  getEffectiveHungarianSongMode,
  interpretGenreRequest,
  matchesSongOrigin,
} from "./genreInterpretationService";

export type CacheFallbackResult = {
  added: number;
  addedSongs: StoredSong[];
  missingBeforeFallback: number;
  matchingCachedTracks: number;
};

export async function addCachedTracksToCurrentSongList(): Promise<CacheFallbackResult> {
  const songList = await readCurrentSongList();
  const playableSongCount = songList.songs.filter(
    hasPlayableYoutubeData,
  ).length;
  const missingBeforeFallback = Math.max(
    songList.targetSongCount - playableSongCount,
    0,
  );

  if (missingBeforeFallback === 0) {
    return {
      added: 0,
      addedSongs: [],
      missingBeforeFallback,
      matchingCachedTracks: 0,
    };
  }

  const songHistory = await readSongHistory();
  const matchingCachedSongs = await findMatchingCachedSongs(songList);
  const embeddableCachedSongs = (
    await Promise.all(
      matchingCachedSongs.map(async (song) => {
        if (!song.youtubeId) {
          return { embeddable: false, song };
        }

        return {
          embeddable: await isYoutubeVideoEmbeddable(song.youtubeId),
          song,
        };
      }),
    )
  )
    .filter(({ embeddable }) => embeddable)
    .map(({ song }) => song);
  const { freshSongs, recentSongs } = partitionSongsByHistory(
    embeddableCachedSongs,
    songHistory,
  );
  const { difficulty } = songList.request;
  const fallbackSongs = [
    ...orderByDifficulty(shuffleSongs(freshSongs), difficulty),
    ...orderByDifficulty(recentSongs, difficulty),
  ].slice(0, missingBeforeFallback);
  const reusedSongCount = Math.max(fallbackSongs.length - freshSongs.length, 0);

  if (reusedSongCount > 0) {
    console.warn(
      `Cache fallback reused ${reusedSongCount} recently played songs because no fresh matching tracks remained.`,
    );
  }

  songList.songs.push(...fallbackSongs);
  songList.generatedSongCount = songList.songs.length;

  await saveCurrentSongListFile(songList);

  return {
    added: fallbackSongs.length,
    addedSongs: fallbackSongs,
    missingBeforeFallback,
    matchingCachedTracks: matchingCachedSongs.length,
  };
}

export async function findMatchingCachedSongs(
  songList: CurrentSongListFile,
): Promise<StoredSong[]> {
  const yearRange = getYearRange(songList.request.decade);
  const cachedTracks = await findCachedTracksByYearRange(
    yearRange.minimumYear,
    yearRange.maximumYear,
  );
  const requestedGenres = getRequestedGenres(songList.request.genre);
  const songMode = getEffectiveHungarianSongMode(
    songList.request.hungarianSongMode,
    await interpretGenreRequest(songList.request.genre).catch(() => null),
  );

  const matchingSongs = rankTiersByViews(
    cachedTracks
      .filter(
        (track) =>
          matchesEveryRequestedGenre(track.genres, requestedGenres) &&
          matchesSongOrigin(track.originCountry, songMode),
      )
      .map(trackToStoredSong)
      .filter(hasPlayableYoutubeData),
    getPopularityGroup,
  );

  return getUniqueSongs(
    matchingSongs.filter(
      (track) =>
        !songList.songs.some((song) => songsHaveSameIdentity(song, track)),
    ),
  );
}

function getPopularityGroup(song: StoredSong): string {
  return `${song.originCountry === "HU" ? "hungarian" : "foreign"} ${Math.floor(song.year / 10)}`;
}

export function trackToStoredSong(track: Track): StoredSong {
  return {
    artist: track.artist,
    duration: track.duration,
    genres: track.genres,
    originCountry: track.originCountry,
    popularityTier: "familiar",
    title: track.title,
    viewCount: track.viewCount === null ? null : Number(track.viewCount),
    year: track.year,
    youtubeId: track.youtubeId,
  };
}
