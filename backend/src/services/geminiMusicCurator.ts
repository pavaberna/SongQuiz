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
import {
  GEMINI_PRIMARY_MODEL,
  GEMINI_SONG_LIST_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";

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

export async function generateSongList(
  params: GenerateSongListParams,
  excludedSongs: SongReference[] = [],
  options: GenerateSongListOptions = {},
): Promise<GeneratedSong[]> {
  if (!Number.isInteger(params.players) || params.players < 1) {
    throw new Error("Invalid number of players.");
  }

  const targetSongCount =
    options.targetSongCount ?? params.players * params.songsPerPlayer;
  const requestedGenres = getRequestedGenres(params.genre);

  const generatedSongCount = Math.max(
    Math.ceil(targetSongCount * SONG_GENERATION_BUFFER_MULTIPLIER),
    targetSongCount + SONG_GENERATION_MIN_EXTRA_SONGS,
  );
  const hungarianSongCount = getHungarianSongCount(
    generatedSongCount,
    params.hungarianSongMode,
  );
  const popularityTierCounts = getPopularityTierCounts(generatedSongCount);
  const curationFocus =
    CURATION_FOCUSES[Math.floor(Math.random() * CURATION_FOCUSES.length)];

  const basePrompt = buildSongListPrompt({
    ...params,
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

  const rawText = response.text?.trim();

  if (!rawText) {
    throw new Error("No response from Gemini API.");
  }

  const jsonText = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  const parsed = JSON.parse(jsonText);

  if (!Array.isArray(parsed)) {
    throw new Error("Gemini response is not a JSON array");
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
    };
  });

  const genreMatchingSongs = songs.filter((song) =>
    matchesEveryRequestedGenre(song.genres, requestedGenres),
  );
  const matchingSongs = getUniqueSongs(genreMatchingSongs);

  const rejectedSongCount = songs.length - genreMatchingSongs.length;
  const duplicateSongCount = genreMatchingSongs.length - matchingSongs.length;

  if (rejectedSongCount > 0) {
    console.warn(
      `Rejected ${rejectedSongCount} songs that did not match every requested genre: ${requestedGenres.join(", ")}.`,
    );
  }

  if (duplicateSongCount > 0) {
    console.warn(`Removed ${duplicateSongCount} duplicate Gemini songs.`);
  }

  const { freshSongs, recentSongs } = partitionSongsByHistory(
    matchingSongs,
    excludedSongs,
  );
  const requiredRecentSongCount = Math.max(
    targetSongCount - freshSongs.length,
    0,
  );
  const allowedRecentSongs = recentSongs.slice(0, requiredRecentSongCount);

  if (allowedRecentSongs.length > 0) {
    console.warn(
      `Gemini did not provide enough fresh songs. Reusing ${allowedRecentSongs.length} of the oldest excluded songs.`,
    );
  }

  const filteredSongs = [...freshSongs, ...allowedRecentSongs];

  if (filteredSongs.length < targetSongCount) {
    console.warn(
      `Only ${filteredSongs.length} unique matching songs remain for ${targetSongCount} required songs. Cache fallback will be needed.`,
    );
  }

  return shuffleSongs(filteredSongs);
}
