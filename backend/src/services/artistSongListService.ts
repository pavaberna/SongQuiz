import { AppError } from "../utils/appError";
import {
  SONG_GENERATION_BUFFER_MULTIPLIER,
  SONG_GENERATION_MIN_EXTRA_SONGS,
} from "../config/songRules";
import { prisma } from "../lib/prisma";
import type {
  CurrentSongListFile,
  GeneratedSong,
  GenerateSongListParams,
  SongPopularityTier,
  StoredSong,
} from "../types/song";
import { normalizeText } from "../utils/trackIdentity";
import { hasPlayableYoutubeData } from "../utils/songValidation";
import { getArtistCatalog, getArtistKey } from "./artistCatalogService";
import {
  getArtistTitleKey,
  readPlayedArtistTitles,
  resetPlayedArtistTitles,
} from "./artistHistoryStore";
import { trackToStoredSong } from "./songCacheFallbackService";
import { shuffleSongs } from "./songDiversityService";
import { getUniqueSongs, songsHaveSameIdentity } from "./songHistoryStore";
import { readCurrentSongList, saveCurrentSongListFile } from "./songListStore";

export const MIN_ARTIST_SONGS_PER_PLAYER = 2;

const TIER_ORDER: SongPopularityTier[] = ["mainstream", "familiar", "discovery"];

export async function generateArtistSongList(
  request: GenerateSongListParams,
): Promise<CurrentSongListFile> {
  const artist = request.artist;

  if (!artist) {
    throw new Error("The artist mode needs an artist.");
  }

  const catalog = await getArtistCatalog(artist);

  if (catalog.length === 0) {
    throw new AppError("artist_no_songs", `No songs were found for ${artist}.`, {
      artist,
    });
  }

  const targetSongCount = request.players * request.songsPerPlayer;
  const candidateCount = Math.max(
    Math.ceil(targetSongCount * SONG_GENERATION_BUFFER_MULTIPLIER),
    targetSongCount + SONG_GENERATION_MIN_EXTRA_SONGS,
  );
  const songs = await attachKnownVideos(
    artist,
    await pickCatalogSongs(artist, catalog, [], candidateCount),
  );
  const songList: CurrentSongListFile = {
    generatedAt: new Date().toISOString(),
    targetSongCount,
    generatedSongCount: songs.length,
    request,
    songs,
  };

  await saveCurrentSongListFile(songList);

  console.log(
    `Artist song list for ${artist}: ${songs.length} songs from a catalog of ${catalog.length}, ${songs.filter(hasPlayableYoutubeData).length} with a known video.`,
  );

  return songList;
}

export async function refillArtistSongList(): Promise<number> {
  const songList = await readCurrentSongList();
  const artist = songList.request.artist;

  if (!artist) {
    return 0;
  }

  const playableSongCount = getUniqueSongs(
    songList.songs.filter(hasPlayableYoutubeData),
  ).length;
  const missing = Math.max(songList.targetSongCount - playableSongCount, 0);
  const catalog = await getArtistCatalog(artist);
  const newSongs = await attachKnownVideos(
    artist,
    await pickCatalogSongs(
      artist,
      catalog,
      songList.songs,
      missing + SONG_GENERATION_MIN_EXTRA_SONGS,
    ),
  );

  songList.songs.push(...newSongs);
  songList.generatedSongCount = songList.songs.length;
  songList.refills = {
    ...songList.refills,
    artist_catalog: (songList.refills?.artist_catalog ?? 0) + 1,
  };
  await saveCurrentSongListFile(songList);

  console.log(
    `Artist song list refill for ${artist} added ${newSongs.length} songs for ${missing} missing playable songs.`,
  );

  return newSongs.length;
}

export async function addArtistDatabaseSongs(): Promise<StoredSong[]> {
  const songList = await readCurrentSongList();
  const artist = songList.request.artist;

  if (!artist) {
    return [];
  }

  const newSongs = (await findArtistTracks(artist)).filter(
    (song) =>
      !songList.songs.some((listSong) => songsHaveSameIdentity(listSong, song)),
  );

  songList.songs.push(...newSongs);
  songList.generatedSongCount = songList.songs.length;
  await saveCurrentSongListFile(songList);

  return newSongs;
}

export async function shrinkArtistSongListToPlayable(): Promise<void> {
  const songList = await readCurrentSongList();
  const players = songList.request.players;
  const playableSongCount = getUniqueSongs(
    songList.songs.filter(hasPlayableYoutubeData),
  ).length;
  const songsPerPlayer = Math.floor(playableSongCount / players);

  if (songsPerPlayer < MIN_ARTIST_SONGS_PER_PLAYER) {
    throw new AppError(
      "artist_too_few_songs",
      `Only ${playableSongCount} playable songs were found for ${songList.request.artist}, too few for ${players} players.`,
      { artist: songList.request.artist ?? "", count: playableSongCount, players },
    );
  }

  songList.targetSongCount = songsPerPlayer * players;
  await saveCurrentSongListFile(songList);

  console.log(
    `Artist mode: ${playableSongCount} playable songs, game shortened to ${songList.targetSongCount} songs (${songsPerPlayer} per player).`,
  );
}

async function pickCatalogSongs(
  artist: string,
  catalog: GeneratedSong[],
  excludedSongs: GeneratedSong[],
  count: number,
): Promise<GeneratedSong[]> {
  const artistKey = getArtistKey(artist);
  const playedTitles = await readPlayedArtistTitles(artistKey);
  const available = catalog.filter(
    (song) =>
      !excludedSongs.some((excludedSong) =>
        songsHaveSameIdentity(excludedSong, song),
      ),
  );
  const unplayed = available.filter(
    (song) => !playedTitles.has(getArtistTitleKey(song.title)),
  );
  const picked = interleaveTiers(unplayed).slice(0, count);

  if (picked.length < count && playedTitles.size > 0) {
    await resetPlayedArtistTitles(artistKey);

    const played = available.filter((song) => !picked.includes(song));
    picked.push(...interleaveTiers(played).slice(0, count - picked.length));
  }

  return picked;
}

function interleaveTiers(songs: GeneratedSong[]): GeneratedSong[] {
  const tiers = TIER_ORDER.map((tier) =>
    shuffleSongs(songs.filter((song) => song.popularityTier === tier)),
  );
  const interleaved: GeneratedSong[] = [];

  while (tiers.some((tier) => tier.length > 0)) {
    for (const tier of tiers) {
      const song = tier.shift();

      if (song) {
        interleaved.push(song);
      }
    }
  }

  return interleaved;
}

async function attachKnownVideos(
  artist: string,
  songs: GeneratedSong[],
): Promise<StoredSong[]> {
  const artistTracks = await findArtistTracks(artist);

  return songs.map((song) => {
    const track = artistTracks.find((artistTrack) =>
      songsHaveSameIdentity(artistTrack, song),
    );

    return track
      ? {
          ...song,
          youtubeId: track.youtubeId,
          duration: track.duration,
          viewCount: track.viewCount,
        }
      : { ...song, youtubeId: null, duration: null, viewCount: null };
  });
}

export async function findArtistTracks(artist: string): Promise<StoredSong[]> {
  const artistText = normalizeText(artist);
  const tracks = await prisma.track.findMany({
    where: { unplayableAt: null },
  });

  return tracks
    .filter((track) => normalizeText(track.artist).includes(artistText))
    .map(trackToStoredSong);
}
