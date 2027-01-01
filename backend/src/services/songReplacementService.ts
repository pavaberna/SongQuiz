import type { GameSession, GameSong } from "../types/game";
import type { SongReplacementSource } from "../types/gameLog";
import type {
  CurrentSongListFile,
  GeneratedSong,
  StoredSong,
} from "../types/song";
import { AppError } from "../utils/appError";
import { calculateStartOffset } from "../utils/gameRound";
import { hasPlayableYoutubeData } from "../utils/songValidation";
import { getArtistCatalog, getArtistKey } from "./artistCatalogService";
import {
  addPlayedArtistSong,
  partitionByPlayedTitles,
  readPlayedArtistTitles,
} from "./artistHistoryStore";
import { findArtistTracks } from "./artistTrackService";
import { logGameEvent } from "./gameLogStore";
import { toLoggedSong } from "./gameSessionService";
import {
  readGameOfRequest,
  saveCurrentGameSession,
} from "./gameSessionStore";
import { generateSongList } from "./geminiMusicCurator";
import { findMatchingCachedSongs, trackToStoredSong } from "./songCacheFallbackService";
import { orderByDifficulty } from "./songDifficultyService";
import { rankTiersByViews, shuffleSongs } from "./songDiversityService";
import {
  addSongToHistory,
  partitionSongsByHistory,
  readSongHistory,
  songsHaveSameIdentity,
  type SongReference,
} from "./songHistoryStore";
import { enrichSongWithCacheOrYoutube } from "./songListEnricher";
import { readCurrentSongListIfExists } from "./songListStore";
import {
  deleteUnplayableTrack,
  findCachedTracksByYearRange,
} from "./trackRepository";
import { isYoutubeVideoEmbeddable } from "./youtubeService";

const CANDIDATE_BATCH_SIZE = 5;
const MAX_CHECKED_CANDIDATES = 15;
const LOOKUP_BATCH_SIZE = 3;
const MAX_LOOKUPS = 6;

type SongReplacement = {
  song: GameSong;
  source: SongReplacementSource;
};

export async function replaceUnplayableSong(
  youtubeId: string,
  errorCode: number,
): Promise<GameSession> {
  const session = await readGameOfRequest();

  if (!isCurrentSongReplaceable(session, youtubeId)) {
    return session;
  }

  await deleteUnplayableTrack(youtubeId).catch((error: unknown) => {
    console.warn("The unplayable track could not be deleted.", error);
  });

  const newSong = await findNewSong(session, youtubeId);
  const latestSession = await readGameOfRequest();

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
): Promise<SongReplacement> {
  const unplayableYoutubeIds = new Set([
    ...(session.unplayableYoutubeIds ?? []),
    youtubeId,
  ]);
  const isNotInGame = (song: StoredSong): boolean =>
    !session.songs.some((gameSong) => songsHaveSameIdentity(gameSong, song));
  const isUsable = (song: StoredSong): boolean =>
    hasPlayableYoutubeData(song) &&
    !unplayableYoutubeIds.has(song.youtubeId ?? "") &&
    isNotInGame(song);

  const artist = session.mode === "artist" ? session.artist : undefined;
  const songList = await readSongListOfGame(session);
  const shuffleByDifficulty = (songs: StoredSong[]): StoredSong[] =>
    orderByDifficulty(shuffleSongs(songs), songList?.request.difficulty);
  const history = await readSongHistory();
  const playedTitles = artist
    ? await readPlayedArtistTitles(getArtistKey(artist))
    : new Set<string>();
  const partition = <T extends SongReference>(songs: T[]) =>
    artist
      ? partitionByPlayedTitles(songs, playedTitles)
      : partitionSongsByHistory(songs, history);
  const listSongs = partition((songList?.songs ?? []).filter(isUsable));
  const matchingSongs = partition(
    (
      await orEmpty(async () => {
        if (artist) {
          return rankTiersByViews(
            await findArtistTracks(artist),
            () => artist,
          );
        }

        return songList ? findMatchingCachedSongs(songList) : [];
      })
    ).filter(isUsable),
  );
  const untriedSongs = partition(
    (songList?.songs ?? []).filter(
      (song) =>
        !hasPlayableYoutubeData(song) &&
        !song.youtubeLookupFailed &&
        isNotInGame(song),
    ),
  ).freshSongs;

  const steps: [SongReplacementSource, () => Promise<GameSong | null>][] = [
    [
      "song_list",
      () => findEmbeddableSong(shuffleByDifficulty(listSongs.freshSongs)),
    ],
    [
      "database",
      () => findEmbeddableSong(shuffleByDifficulty(matchingSongs.freshSongs)),
    ],
    ["youtube_lookup", () => lookUpSong(untriedSongs, isUsable)],
    [
      "generated",
      async () =>
        lookUpSong(
          partition(
            await orEmpty(() =>
              generateNewSongs(session, songList, [
                ...history,
                ...session.songs,
              ]),
            ),
          ).freshSongs.filter(isNotInGame),
          isUsable,
        ),
    ],
    [
      "recently_played",
      () =>
        findEmbeddableSong([
          ...matchingSongs.recentSongs,
          ...listSongs.recentSongs,
        ]),
    ],
    [
      "any_database_song",
      async () => {
        const { freshSongs, recentSongs } = partitionSongsByHistory(
          (await orEmpty(() => findCachedTracksByYearRange()))
            .map(trackToStoredSong)
            .filter(isUsable),
          history,
        );

        return findEmbeddableSong([
          ...shuffleSongs(freshSongs),
          ...recentSongs,
        ]);
      },
    ],
  ];

  for (const [source, findSong] of steps) {
    const song = await findSong();

    if (song) {
      return { song, source };
    }
  }

  throw new AppError(
    "not_enough_songs",
    "No playable replacement was found for the current song.",
  );
}

async function readSongListOfGame(
  session: GameSession,
): Promise<CurrentSongListFile | null> {
  const songList = await readCurrentSongListIfExists();

  return songList !== null &&
    songList.request.decade === session.decade &&
    songList.request.genre === session.genre &&
    (songList.request.mode ?? "classic") === (session.mode ?? "classic") &&
    songList.request.artist === session.artist
    ? songList
    : null;
}

async function generateNewSongs(
  session: GameSession,
  songList: CurrentSongListFile | null,
  excludedSongs: SongReference[],
): Promise<StoredSong[]> {
  if (session.mode === "artist") {
    return session.artist
      ? orderByDifficulty(
          shuffleSongs(await getArtistCatalog(session.artist)),
          songList?.request.difficulty,
        ).map(withoutYoutubeData)
      : [];
  }

  if (!songList) {
    return [];
  }

  const songs = await generateSongList(songList.request, excludedSongs, {
    targetSongCount: 1,
  });

  return songs.map(withoutYoutubeData);
}

function withoutYoutubeData(song: GeneratedSong): StoredSong {
  return { ...song, youtubeId: null, duration: null, viewCount: null };
}

async function orEmpty<T>(readSongs: () => Promise<T[]>): Promise<T[]> {
  try {
    return await readSongs();
  } catch (error) {
    console.warn("A source of replacement songs failed.", error);
    return [];
  }
}

async function lookUpSong(
  candidates: StoredSong[],
  isUsable: (song: StoredSong) => boolean,
): Promise<GameSong | null> {
  const lookedUpCandidates = candidates.slice(0, MAX_LOOKUPS);

  for (
    let start = 0;
    start < lookedUpCandidates.length;
    start += LOOKUP_BATCH_SIZE
  ) {
    const songs = await Promise.all(
      lookedUpCandidates
        .slice(start, start + LOOKUP_BATCH_SIZE)
        .map(async (candidate) => {
          const song = { ...candidate };

          try {
            await enrichSongWithCacheOrYoutube(song);
            return song;
          } catch {
            return null;
          }
        }),
    );
    const song = songs.find((found) => found !== null && isUsable(found));

    if (song) {
      return { ...song, played: false };
    }
  }

  return null;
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
  { song, source }: SongReplacement,
): Promise<GameSession> {
  const round = session.currentRound;

  if (!round || typeof song.duration !== "number") {
    return session;
  }

  const failedSong = round.currentSong;
  const failedIndex = session.songs.findIndex(
    (gameSong) => gameSong.youtubeId === youtubeId,
  );
  const playedSong: GameSong = { ...song, played: true };

  session.unplayableYoutubeIds = [
    ...(session.unplayableYoutubeIds ?? []),
    youtubeId,
  ];
  session.songs.splice(failedIndex, 1, playedSong);
  round.currentSong = { ...playedSong };
  round.startOffset = calculateStartOffset(song.duration);
  round.startedAt = new Date().toISOString();
  round.status = "playing";

  await saveCurrentGameSession(session);
  await addSongToHistory(song);

  if (session.mode === "artist" && session.artist) {
    await addPlayedArtistSong(getArtistKey(session.artist), song);
  }

  await logGameEvent({
    kind: "song_replaced",
    gameId: session.id,
    roundNumber: round.roundNumber,
    playerId: round.currentPlayer.id,
    errorCode,
    failedSong: toLoggedSong(failedSong),
    replacementSong: toLoggedSong(song),
    source,
  });

  return session;
}
