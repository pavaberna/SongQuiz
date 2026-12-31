import { mapToMainGenres } from "../config/genres";
import type { Track } from "@prisma/client";
import { prisma } from "../lib/prisma";
import type { StoredSong } from "../types/song";

export async function findCachedTrackByYoutubeId(
  youtubeId: string,
): Promise<Track | null> {
  return prisma.track.findUnique({
    where: { youtubeId },
  });
}

export async function findCachedTrackBySong(
  artist: string,
  title: string,
): Promise<Track | null> {
  return prisma.track.findFirst({
    where: {
      unplayableAt: null,
      artist: {
        equals: artist,
        mode: "insensitive",
      },
      title: {
        equals: title,
        mode: "insensitive",
      },
    },
  });
}

export async function findCachedTracksByYearRange(
  minimumYear?: number,
  maximumYear?: number,
): Promise<Track[]> {
  const hasYearRange =
    minimumYear !== undefined && maximumYear !== undefined;

  return prisma.track.findMany({
    where: {
      unplayableAt: null,
      ...(hasYearRange ? { year: { gte: minimumYear, lte: maximumYear } } : {}),
    },
  });
}

export async function findUnplayableYoutubeIds(
  youtubeIds: string[],
): Promise<Set<string>> {
  const tracks = await prisma.track.findMany({
    select: { youtubeId: true },
    where: { unplayableAt: { not: null }, youtubeId: { in: youtubeIds } },
  });

  return new Set(tracks.map(({ youtubeId }) => youtubeId));
}

export async function markTrackUnplayable(youtubeId: string): Promise<void> {
  await prisma.track.updateMany({
    data: { unplayableAt: new Date() },
    where: { youtubeId },
  });
}

export async function saveTrackToCache(song: StoredSong): Promise<Track> {
  if (!song.youtubeId || !song.duration) {
    throw new Error("Cannot cache song without youtubeId and duration.");
  }

  const viewCount =
    typeof song.viewCount === "number" ? BigInt(song.viewCount) : undefined;
  const genres = mapToMainGenres(song.genres);
  const originCountry = song.originCountry ?? undefined;

  const existingSong = await findCachedTrackBySong(song.artist, song.title);

  if (existingSong) {
    return prisma.track.update({
      where: { id: existingSong.id },
      data: {
        title: song.title,
        artist: song.artist,
        year: song.year,
        genres,
        duration: song.duration,
        ...(viewCount !== undefined && { viewCount }),
        ...(originCountry !== undefined && { originCountry }),
      },
    });
  }

  return prisma.track.upsert({
    where: {
      youtubeId: song.youtubeId,
    },
    update: {
      title: song.title,
      artist: song.artist,
      year: song.year,
      genres,
      duration: song.duration,
      ...(viewCount !== undefined && { viewCount }),
      ...(originCountry !== undefined && { originCountry }),
    },
    create: {
      youtubeId: song.youtubeId,
      title: song.title,
      artist: song.artist,
      year: song.year,
      genres,
      duration: song.duration,
      viewCount: viewCount ?? null,
      originCountry: originCountry ?? null,
    },
  });
}
export async function countCachedTracks(): Promise<number> {
  return prisma.track.count();
}
