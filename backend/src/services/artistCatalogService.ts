import { toGeminiError } from "../utils/appError";
import type { ArtistCatalogSong } from "@prisma/client";

import { MAIN_GENRES, mapToMainGenres } from "../config/genres";
import { prisma } from "../lib/prisma";
import type { GeneratedSong, SongPopularityTier } from "../types/song";
import { getCoreTitle, getMainArtist, normalizeText } from "../utils/trackIdentity";
import {
  GEMINI_PRIMARY_MODEL,
  GEMINI_SONG_LIST_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";
import { refreshArtistViewCounts } from "./artistTrackService";
import { logGameEvent } from "./gameLogStore";

const CATALOG_MAX_AGE_DAYS = 30;
const MAX_CATALOG_SONGS = 60;
const POPULARITY_TIERS: SongPopularityTier[] = [
  "mainstream",
  "familiar",
  "discovery",
];

export function getArtistKey(artist: string): string {
  return getMainArtist(artist);
}

export async function getArtistCatalog(
  artist: string,
): Promise<GeneratedSong[]> {
  const artistKey = getArtistKey(artist);
  const storedSongs = await prisma.artistCatalogSong.findMany({
    where: { artistKey },
  });
  const newestFetch = Math.max(
    0,
    ...storedSongs.map((song) => song.createdAt.getTime()),
  );
  const isFresh =
    storedSongs.length > 0 &&
    Date.now() - newestFetch < CATALOG_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

  if (isFresh) {
    return storedSongs.map(toGeneratedSong);
  }

  let fetchedSongs: GeneratedSong[];

  try {
    fetchedSongs = await fetchArtistCatalog(
      artist,
      storedSongs.map((song) => song.title),
    );
  } catch (error) {
    if (storedSongs.length > 0) {
      return storedSongs.map(toGeneratedSong);
    }

    throw error;
  }

  if (fetchedSongs.length > 0) {
    const storedSongsByTitle = new Map(
      storedSongs.map((song) => [getCoreTitle(song.title), song]),
    );
    const newSongs = fetchedSongs.filter(
      (song) => !storedSongsByTitle.has(getCoreTitle(song.title)),
    );

    for (const song of fetchedSongs) {
      const storedSong = storedSongsByTitle.get(getCoreTitle(song.title));

      if (storedSong && storedSong.popularityTier !== song.popularityTier) {
        await prisma.artistCatalogSong.update({
          where: { id: storedSong.id },
          data: { popularityTier: song.popularityTier },
        });
      }
    }

    await prisma.artistCatalogSong.createMany({
      data: newSongs.map((song) => ({
        artistKey,
        artist: song.artist,
        title: song.title,
        year: song.year,
        genres: song.genres,
        popularityTier: song.popularityTier,
        originCountry: song.originCountry ?? null,
      })),
      skipDuplicates: true,
    });
    await prisma.artistCatalogSong.updateMany({
      where: { artistKey },
      data: { createdAt: new Date() },
    });
    await refreshArtistViewCounts(artist).catch((error: unknown) => {
      console.warn(`The view counts of ${artist} were not refreshed.`, error);
    });
  }

  const catalog = await prisma.artistCatalogSong.findMany({
    where: { artistKey },
  });

  return catalog.map(toGeneratedSong);
}

function toGeneratedSong(song: ArtistCatalogSong): GeneratedSong {
  return {
    artist: song.artist,
    title: song.title,
    year: song.year,
    genres: song.genres,
    popularityTier: POPULARITY_TIERS.includes(
      song.popularityTier as SongPopularityTier,
    )
      ? (song.popularityTier as SongPopularityTier)
      : "familiar",
    originCountry: song.originCountry,
  };
}

async function fetchArtistCatalog(
  artist: string,
  knownTitles: string[],
): Promise<GeneratedSong[]> {
  const startedAt = performance.now();
  let model: string | undefined;
  let rawSongs: GeneratedSong[] = [];
  let songs: GeneratedSong[] = [];
  let errorMessage: string | undefined;
  let fetchError: unknown;

  const prompt = `
You are building the song list of one artist for a music quiz played by Hungarian users.
Artist: ${artist}
Today: ${new Date().toISOString().slice(0, 10)}

Use Google Search to list the songs of this artist:
- Only officially released songs where ${artist} is the main or a credited artist.
- List as many songs as the artist has, up to ${MAX_CATALOG_SONGS}. An artist with several albums usually has 30 or more songs: go through their albums and singles, not only the hits. A short list makes the game repeat the same songs.
- Search for the newest releases too: include the songs released in the last two years.
- Start with the biggest hits, then songs known to fans, then album tracks and deep cuts.
- Only songs that have an official or widely viewed upload on YouTube, so they can be played.
- No live versions, remixes, covers, interludes, skits or intros, and every song only once.
- "artist": the credited artist line as released, e.g. "${artist} feat. Someone".
- "title": the song title as released, without "(Official Video)" or similar.
- "year": the song's original release year.
- "genres": 1-3 of these main genres: ${MAIN_GENRES.join(", ")}.
- "popularityTier": "mainstream" for the artist's biggest hits, "familiar" for songs their listeners know, "discovery" for lesser-known tracks.
- "originCountry": ISO 3166-1 alpha-2 code of the artist's country.${
    knownTitles.length === 0
      ? ""
      : `

These songs are already in our list: ${knownTitles.join("; ")}.
Return the new and the missing songs first, then the listed ones with their current popularityTier and exactly the same title.`
  }

Return only a JSON array.`;

  try {
    const response = await generateTextWithFallback({
      contents: prompt,
      fallbackModel: GEMINI_SONG_LIST_FALLBACK_MODEL,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              artist: { type: "string" },
              title: { type: "string" },
              year: { type: "integer" },
              genres: { type: "array", items: { type: "string" } },
              popularityTier: {
                type: "string",
                enum: [...POPULARITY_TIERS],
              },
              originCountry: { type: "string" },
            },
            required: [
              "artist",
              "title",
              "year",
              "genres",
              "popularityTier",
              "originCountry",
            ],
          },
        },
        tools: [{ googleSearch: {} }],
      },
    });
    model = response.model;
    rawSongs = parseCatalogResponse(response.text ?? "[]");
    songs = keepArtistSongs(rawSongs, artist).slice(0, MAX_CATALOG_SONGS);

    console.log(
      `Artist catalog for ${artist}: ${songs.length} songs (${rawSongs.length} returned) with ${model} and web search.`,
    );
  } catch (error) {
    fetchError = error;
    errorMessage =
      error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
    console.warn(`Artist catalog for ${artist} failed: ${errorMessage}`);
  }

  await logGameEvent({
    kind: "song_generation",
    source: "artist_catalog",
    request: {
      mode: "artist",
      artist,
      players: 0,
      decade: "mixed",
      genre: "",
      hungarianSongMode: "mixed",
      songsPerPlayer: 0,
    },
    genreInterpretation: null,
    effectiveHungarianSongMode: "mixed",
    targetSongCount: MAX_CATALOG_SONGS,
    requestedSongCount: MAX_CATALOG_SONGS,
    excludedSongCount: 0,
    model: model ?? GEMINI_PRIMARY_MODEL,
    durationMs: Math.round(performance.now() - startedAt),
    generatedSongs: rawSongs,
    rejectedByGenre: [],
    rejectedByOrigin: [],
    rejectedOther: rawSongs.filter((song) => !songs.includes(song)),
    duplicateCount: 0,
    returnedSongCount: songs.length,
    ...(errorMessage ? { error: errorMessage } : {}),
  });

  if (fetchError !== undefined) {
    throw toGeminiError(fetchError);
  }

  return songs;
}

function parseCatalogResponse(text: string): GeneratedSong[] {
  const parsed = JSON.parse(
    text
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim(),
  ) as unknown;

  if (!Array.isArray(parsed)) {
    throw new Error("The artist catalog response is not a JSON array.");
  }

  return parsed.flatMap((item): GeneratedSong[] => {
    const song = item as Record<string, unknown>;

    if (
      typeof song.artist !== "string" ||
      typeof song.title !== "string" ||
      typeof song.year !== "number" ||
      !song.title.trim()
    ) {
      return [];
    }

    const genres = Array.isArray(song.genres)
      ? song.genres.filter((genre): genre is string => typeof genre === "string")
      : [];

    return [
      {
        artist: song.artist.trim(),
        title: song.title.trim(),
        year: song.year,
        genres: mapToMainGenres(genres),
        popularityTier: POPULARITY_TIERS.includes(
          song.popularityTier as SongPopularityTier,
        )
          ? (song.popularityTier as SongPopularityTier)
          : "familiar",
        originCountry:
          typeof song.originCountry === "string" && song.originCountry.trim()
            ? song.originCountry.trim().toUpperCase()
            : null,
      },
    ];
  });
}

function keepArtistSongs(
  songs: GeneratedSong[],
  artist: string,
): GeneratedSong[] {
  const artistText = normalizeText(artist);
  const seenTitles = new Set<string>();

  return songs.filter((song) => {
    const titleKey = getCoreTitle(song.title);

    if (
      !normalizeText(song.artist).includes(artistText) ||
      !titleKey ||
      seenTitles.has(titleKey)
    ) {
      return false;
    }

    seenTitles.add(titleKey);
    return true;
  });
}
