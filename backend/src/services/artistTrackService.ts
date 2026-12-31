import { prisma } from "../lib/prisma";
import type { StoredSong } from "../types/song";
import { normalizeText } from "../utils/trackIdentity";
import { trackToStoredSong } from "./songCacheFallbackService";
import { fetchYoutubeViewCounts } from "./youtubeService";

export async function findArtistTracks(artist: string): Promise<StoredSong[]> {
  const artistText = normalizeText(artist);
  const tracks = await prisma.track.findMany();

  return tracks
    .filter((track) => normalizeText(track.artist).includes(artistText))
    .map(trackToStoredSong);
}

export async function refreshArtistViewCounts(artist: string): Promise<number> {
  const songs = await findArtistTracks(artist);
  const viewCounts = await fetchYoutubeViewCounts(
    songs.flatMap((song) => song.youtubeId ?? []),
  );
  const changedSongs = songs.filter((song) => {
    const viewCount = viewCounts.get(song.youtubeId ?? "");

    return viewCount !== undefined && viewCount !== song.viewCount;
  });

  await prisma.$transaction(
    changedSongs.map((song) =>
      prisma.track.updateMany({
        data: { viewCount: BigInt(viewCounts.get(song.youtubeId ?? "") ?? 0) },
        where: { youtubeId: song.youtubeId ?? "" },
      }),
    ),
  );

  return changedSongs.length;
}
