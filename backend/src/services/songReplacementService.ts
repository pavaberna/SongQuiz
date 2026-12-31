import type { GameSession, GameSong } from "../types/game";
import type { SongReplacementSource } from "../types/gameLog";
import type { StoredSong } from "../types/song";
import { calculateStartOffset } from "../utils/gameRound";
import { hasPlayableYoutubeData } from "../utils/songValidation";
import { getArtistKey } from "./artistCatalogService";
import { addPlayedArtistTitle } from "./artistHistoryStore";
import { findArtistTracks } from "./artistSongListService";
import { logGameEvent } from "./gameLogStore";
import { logGameEnd, toLoggedSong } from "./gameSessionService";
import {
  readCurrentGameSession,
  saveCurrentGameSession,
} from "./gameSessionStore";
import { findMatchingCachedSongs } from "./songCacheFallbackService";
import { shuffleSongs } from "./songDiversityService";
import {
  addSongToHistory,
  partitionSongsByHistory,
  readSongHistory,
  songsHaveSameIdentity,
} from "./songHistoryStore";
import { readCurrentSongListIfExists } from "./songListStore";
import { markTrackUnplayable } from "./trackRepository";
import { isYoutubeVideoEmbeddable } from "./youtubeService";

const BLOCKED_VIDEO_ERROR_CODES = new Set([100, 101, 150]);
const CANDIDATE_BATCH_SIZE = 5;
const MAX_CHECKED_CANDIDATES = 15;

type SongReplacement = {
  song: GameSong | null;
  source: SongReplacementSource;
};

export async function replaceUnplayableSong(
  youtubeId: string,
  errorCode: number,
): Promise<GameSession> {
  const session = await readCurrentGameSession();

  if (!isCurrentSongReplaceable(session, youtubeId)) {
    return session;
  }

  if (BLOCKED_VIDEO_ERROR_CODES.has(errorCode)) {
    await markTrackUnplayable(youtubeId).catch((error: unknown) => {
      console.warn("The unplayable track could not be marked.", error);
    });
  }

  const newSong = await findNewSong(session, youtubeId);
  const latestSession = await readCurrentGameSession();

  if (
    latestSession.id !== session.id ||
    !isCurrentSongReplaceable(latestSession, youtubeId)
  ) {
    return latestSession;
  }

  return applyReplacement(latestSession, youtubeId, errorCode, newSong);
}

function isCurrentSongReplaceable(
  session: GameSession,
  youtubeId: string,
): boolean {
  return (
    session.status !== "finished" &&
    session.currentRound !== null &&
    session.currentRound.status !== "completed" &&
    session.currentRound.currentSong.youtubeId === youtubeId
  );
}

async function findNewSong(
  session: GameSession,
  youtubeId: string,
): Promise<SongReplacement | null> {
  const unplayableYoutubeIds = new Set([
    ...(session.unplayableYoutubeIds ?? []),
    youtubeId,
  ]);
  const isUsable = (song: StoredSong): boolean =>
    hasPlayableYoutubeData(song) &&
    !unplayableYoutubeIds.has(song.youtubeId ?? "") &&
    !session.songs.some((gameSong) => songsHaveSameIdentity(gameSong, song));

  const songList = await readCurrentSongListIfExists();
  const isSongListOfThisGame =
    songList !== null &&
    songList.request.decade === session.decade &&
    songList.request.genre === session.genre &&
    (songList.request.mode ?? "classic") === (session.mode ?? "classic") &&
    songList.request.artist === session.artist;

  if (!isSongListOfThisGame) {
    return null;
  }

  const isArtistMode = session.mode === "artist" && session.artist;
  const songHistory = isArtistMode ? [] : await readSongHistory();
  const listSongs = partitionSongsByHistory(
    songList.songs.filter(isUsable),
    songHistory,
  );
  const listSong = await findEmbeddableSong(shuffleSongs(listSongs.freshSongs));

  if (listSong) {
    return { song: listSong, source: "song_list" };
  }

  const cachedSongs = await (
    isArtistMode && session.artist
      ? findArtistTracks(session.artist)
      : findMatchingCachedSongs(songList)
  ).catch((error: unknown) => {
    console.warn("No replacement could be read from the database.", error);
    return [];
  });
  const databaseSongs = partitionSongsByHistory(
    cachedSongs.filter(isUsable),
    songHistory,
  );
  const databaseSong = await findEmbeddableSong([
    ...shuffleSongs(databaseSongs.freshSongs),
    ...databaseSongs.recentSongs,
    ...listSongs.recentSongs,
  ]);

  return databaseSong ? { song: databaseSong, source: "database" } : null;
}

async function findEmbeddableSong(
  candidates: StoredSong[],
): Promise<GameSong | null> {
  const checkedCandidates = candidates.slice(0, MAX_CHECKED_CANDIDATES);

  for (
    let start = 0;
    start < checkedCandidates.length;
    start += CANDIDATE_BATCH_SIZE
  ) {
    const batch = checkedCandidates.slice(start, start + CANDIDATE_BATCH_SIZE);
    const embeddable = await Promise.all(
      batch.map((song) => isYoutubeVideoEmbeddable(song.youtubeId ?? "")),
    );
    const song = batch.find((_, index) => embeddable[index]);

    if (song) {
      return { ...song, played: false };
    }
  }

  return null;
}

async function applyReplacement(
  session: GameSession,
  youtubeId: string,
  errorCode: number,
  newSong: SongReplacement | null,
): Promise<GameSession> {
  const round = session.currentRound;

  if (!round) {
    return session;
  }

  const failedSong = round.currentSong;
  const failedIndex = session.songs.findIndex(
    (song) => song.youtubeId === youtubeId,
  );

  session.unplayableYoutubeIds = [
    ...(session.unplayableYoutubeIds ?? []),
    youtubeId,
  ];

  let replacement: SongReplacement;

  if (newSong?.song) {
    session.songs.splice(failedIndex, 1, newSong.song);
    replacement = newSong;
  } else {
    session.songs.splice(failedIndex, 1);
    const nextSong = session.songs.find((song) => !song.played) ?? null;
    replacement = {
      song: nextSong,
      source: nextSong ? "next_song" : "none",
    };
  }

  const { song, source } = replacement;

  if (song && typeof song.duration === "number") {
    song.played = true;
    round.currentSong = { ...song };
    round.startOffset = calculateStartOffset(song.duration);
    round.startedAt = new Date().toISOString();
    round.status = "playing";
  } else {
    session.currentRound = null;
    session.status = "finished";
  }

  await saveCurrentGameSession(session);

  if (song) {
    await addSongToHistory(song);

    if (session.mode === "artist" && session.artist) {
      await addPlayedArtistTitle(getArtistKey(session.artist), song.title);
    }
  }

  await logGameEvent({
    kind: "song_replaced",
    gameId: session.id,
    roundNumber: round.roundNumber,
    playerId: round.currentPlayer.id,
    errorCode,
    failedSong: toLoggedSong(failedSong),
    replacementSong: song ? toLoggedSong(song) : null,
    source,
  });

  if (session.status === "finished") {
    await logGameEnd(session, "no_songs_left");
  }

  return session;
}
