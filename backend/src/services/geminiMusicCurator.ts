import {
  SONG_GENERATION_BUFFER_MULTIPLIER,
  SONG_GENERATION_MIN_EXTRA_SONGS,
  MAX_HUNGARIAN_SONG_RATIO,
  MIN_HUNGARIAN_SONG_RATIO,
} from "../config/songRules";
import { buildSongListPrompt } from "../prompts/songListPrompt";
import type {
  GeneratedSong,
  GenerateSongListOptions,
  GenerateSongListParams,
} from "../types/song";
import { buildSongListResponseSchema } from "../schemas/songListSchema";
import { getPopularityTierCounts, shuffleSongs } from "./songDiversityService";
import {
  getRequestedGenres,
  matchesEveryRequestedGenre,
} from "./songGenreService";
import {
  getUniqueSongs,
  partitionSongsByHistory,
  type SongReference,
} from "./songHistoryStore";
import { randomUUID } from "node:crypto";
import { logGameEvent } from "./gameLogStore";
import {
  type GenreInterpretation,
  getEffectiveHungarianSongMode,
  interpretGenreRequest,
  matchesSongOrigin,
} from "./genreInterpretationService";
import {
  GEMINI_PRIMARY_MODEL,
  GEMINI_SONG_LIST_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";
import { AppError } from "../utils/appError";
import { isYearInMusicPeriod } from "../utils/musicPeriod";

const CURATION_FOCUSES = [
  "Balance radio hits, fan favourites, and overlooked tracks.",
  "Prefer recognizable songs that are not always the first obvious quiz choice.",
  "Mix commercial hits with credible local, alternative, and cult favourites.",
  "Explore different artists and scenes while preserving Hungarian cultural relevance.",
] as const;

const WEB_SEARCH_INSTRUCTION = `

WEB SEARCH:
- Use Google Search to check every song before you return it.
- Return only songs that really exist with exactly this artist and title, and that have an official or widely viewed upload on YouTube.
- Correct the artist, title and year to what the search results show.`;

function getHungarianSongCount(
  totalSongCount: number,
  mode: GenerateSongListParams["hungarianSongMode"],
): number {
  if (mode === "hungarian_only") {
    return totalSongCount;
  }

  if (mode === "foreign_only") {
    return 0;
  }

  const minimumCount = Math.max(
    1,
    Math.round(totalSongCount * MIN_HUNGARIAN_SONG_RATIO),
  );

  const maximumCount = Math.max(
    minimumCount,
    Math.round(totalSongCount * MAX_HUNGARIAN_SONG_RATIO),
  );

  return (
    Math.floor(Math.random() * (maximumCount - minimumCount + 1)) + minimumCount
  );
}

type GenerationTrace = {
  genreInterpretation?: GenreInterpretation | null;
  effectiveHungarianSongMode?: GenerateSongListParams["hungarianSongMode"];
  rejectedByOrigin: GeneratedSong[];
  rejectedByPeriod: GeneratedSong[];
  rejectedAsRecent: GeneratedSong[];
  targetSongCount: number;
  requestedSongCount: number;
  model?: string;
  generatedSongs: GeneratedSong[];
  rejectedByGenre: GeneratedSong[];
  duplicateCount: number;
};

/** Generates songs with Gemini and writes the input and output to the game log. */
export async function generateSongList(
  params: GenerateSongListParams,
  excludedSongs: SongReference[] = [],
  options: GenerateSongListOptions = {},
): Promise<GeneratedSong[]> {
  const startedAt = performance.now();
  const trace: GenerationTrace = {
    targetSongCount:
      options.targetSongCount ?? params.players * params.songsPerPlayer,
    requestedSongCount: 0,
    generatedSongs: [],
    rejectedByGenre: [],
    rejectedByOrigin: [],
    rejectedByPeriod: [],
    rejectedAsRecent: [],
    duplicateCount: 0,
  };
  let songs: GeneratedSong[] = [];
  let errorMessage: string | undefined;

  try {
    songs = await generateSongListWithTrace(
      params,
      excludedSongs,
      options,
      trace,
    );
    return songs;
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Unknown error";
    throw error;
  } finally {
    await logGameEvent({
      kind: "song_generation",
      source:
        options.targetSongCount === undefined
          ? "initial"
          : options.useWebSearch
            ? "web_search"
            : "knowledge",
      request: params,
      genreInterpretation: trace.genreInterpretation ?? null,
      effectiveHungarianSongMode:
        trace.effectiveHungarianSongMode ?? params.hungarianSongMode,
      targetSongCount: trace.targetSongCount,
      requestedSongCount: trace.requestedSongCount,
      excludedSongCount: excludedSongs.length,
      model: trace.model,
      durationMs: Math.round(performance.now() - startedAt),
      generatedSongs: trace.generatedSongs,
      rejectedByGenre: trace.rejectedByGenre,
      rejectedByOrigin: trace.rejectedByOrigin,
      rejectedByPeriod: trace.rejectedByPeriod,
      rejectedAsRecent: trace.rejectedAsRecent,
      duplicateCount: trace.duplicateCount,
      returnedSongCount: songs.length,
      ...(errorMessage ? { error: errorMessage } : {}),
    });
  }
}

async function generateSongListWithTrace(
  params: GenerateSongListParams,
  excludedSongs: SongReference[],
  options: GenerateSongListOptions,
  trace: GenerationTrace,
): Promise<GeneratedSong[]> {
  if (!Number.isInteger(params.players) || params.players < 1) {
    throw new Error("Invalid number of players.");
  }

  const targetSongCount = trace.targetSongCount;
  const requestedGenres = getRequestedGenres(params.genre);

  const generatedSongCount = Math.max(
    Math.ceil(targetSongCount * SONG_GENERATION_BUFFER_MULTIPLIER),
    targetSongCount + SONG_GENERATION_MIN_EXTRA_SONGS,
  );
  trace.requestedSongCount = generatedSongCount;

  // A culture-bound genre (mulatós, K-pop, ...) overrides the song mode.
  let genreInterpretation: GenreInterpretation | null = null;
  try {
    genreInterpretation = await interpretGenreRequest(params.genre);
  } catch (error) {
    console.warn(
      `Genre interpretation failed, using the request as given: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}`,
    );
  }
  const effectiveSongMode = getEffectiveHungarianSongMode(
    params.hungarianSongMode,
    genreInterpretation,
  );
  trace.genreInterpretation = genreInterpretation;
  trace.effectiveHungarianSongMode = effectiveSongMode;

  const hungarianSongCount = getHungarianSongCount(
    generatedSongCount,
    effectiveSongMode,
  );
  const popularityTierCounts = getPopularityTierCounts(generatedSongCount);
  const curationFocus =
    CURATION_FOCUSES[Math.floor(Math.random() * CURATION_FOCUSES.length)];

  const basePrompt = buildSongListPrompt({
    ...params,
    hungarianSongMode: effectiveSongMode,
    genreDescription: genreInterpretation?.description,
    curationFocus,
    excludedSongs,
    generatedSongCount,
    hungarianSongCount,
    popularityTierCounts,
    requestedGenres,
    variationId: randomUUID(),
  });
  const prompt = options.useWebSearch
    ? basePrompt + WEB_SEARCH_INSTRUCTION
    : basePrompt;

  console.log(
    `Generating ${generatedSongCount} songs, including ${hungarianSongCount} Hungarian songs, for ${targetSongCount} required playable songs with ${GEMINI_PRIMARY_MODEL}${options.useWebSearch ? " and web search" : ""}...`,
  );

  const response = await generateTextWithFallback({
    contents: prompt,
    fallbackModel: GEMINI_SONG_LIST_FALLBACK_MODEL,
    config: {
      responseJsonSchema: buildSongListResponseSchema(generatedSongCount),
      responseMimeType: "application/json",
      ...(options.useWebSearch ? { tools: [{ googleSearch: {} }] } : {}),
    },
  });

  trace.model = response.model;
  const rawText = response.text?.trim();

  if (!rawText) {
    throw new AppError("gemini_error", "No response from Gemini API.");
  }

  const jsonText = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  const parsed = JSON.parse(jsonText);

  if (!Array.isArray(parsed)) {
    throw new AppError("gemini_error", "Gemini response is not a JSON array");
  }

  if (parsed.length !== generatedSongCount) {
    throw new Error(
      `Expected ${generatedSongCount} songs, but got ${parsed.length}`,
    );
  }

  const songs: GeneratedSong[] = parsed.map((item, index) => {
    const song = item as Record<string, unknown>;
    const popularityTier = song.popularityTier;

    if (
      typeof song.artist !== "string" ||
      typeof song.title !== "string" ||
      typeof song.year !== "number" ||
      !Array.isArray(song.genres) ||
      !song.genres.every((genre) => typeof genre === "string") ||
      (popularityTier !== "mainstream" &&
        popularityTier !== "familiar" &&
        popularityTier !== "discovery")
    ) {
      throw new Error(`Invalid song format at index ${index}.`);
    }

    return {
      artist: song.artist,
      title: song.title,
      year: song.year,
      genres: song.genres,
      popularityTier,
      originCountry:
        typeof song.originCountry === "string" &&
        /^[A-Z]{2}$/.test(song.originCountry.trim().toUpperCase())
          ? song.originCountry.trim().toUpperCase()
          : null,
    };
  });

  trace.generatedSongs = songs;

  const genreMatchingSongs = songs.filter((song) =>
    matchesEveryRequestedGenre(song.genres, requestedGenres),
  );
  trace.rejectedByGenre = songs.filter(
    (song) => !genreMatchingSongs.includes(song),
  );
  // Safety net: drop songs whose origin contradicts the effective mode.
  const originMatchingSongs = genreMatchingSongs.filter((song) =>
    matchesSongOrigin(song.originCountry, effectiveSongMode),
  );
  trace.rejectedByOrigin = genreMatchingSongs.filter(
    (song) => !originMatchingSongs.includes(song),
  );
  // Safety net: drop songs released outside the requested period.
  const periodMatchingSongs = originMatchingSongs.filter((song) =>
    isYearInMusicPeriod(song.year, params.decade),
  );
  trace.rejectedByPeriod = originMatchingSongs.filter(
    (song) => !periodMatchingSongs.includes(song),
  );

  if (trace.rejectedByPeriod.length > 0) {
    console.warn(
      `Rejected ${trace.rejectedByPeriod.length} Gemini songs released outside ${params.decade}.`,
    );
  }

  const matchingSongs = getUniqueSongs(periodMatchingSongs);

  const rejectedSongCount = songs.length - genreMatchingSongs.length;
  const duplicateSongCount = periodMatchingSongs.length - matchingSongs.length;
  trace.duplicateCount = duplicateSongCount;

  if (rejectedSongCount > 0) {
    console.warn(
      `Rejected ${rejectedSongCount} songs that did not match every requested genre: ${requestedGenres.join(", ")}.`,
    );
  }

  if (duplicateSongCount > 0) {
    console.warn(`Removed ${duplicateSongCount} duplicate Gemini songs.`);
  }

  // Recently played songs are never taken from Gemini: a shortage goes to the
  // refill steps and the database fallback instead.
  const { freshSongs, recentSongs } = partitionSongsByHistory(
    matchingSongs,
    excludedSongs,
  );

  trace.rejectedAsRecent = recentSongs;

  if (recentSongs.length > 0) {
    console.warn(
      `Rejected ${recentSongs.length} Gemini songs that were played recently or are already in the list.`,
    );
  }

  const filteredSongs = freshSongs;

  if (filteredSongs.length < targetSongCount) {
    console.warn(
      `Only ${filteredSongs.length} unique matching songs remain for ${targetSongCount} required songs. Cache fallback will be needed.`,
    );
  }

  return shuffleSongs(filteredSongs);
}
