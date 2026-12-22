import { ThinkingLevel } from "@google/genai";

import { MAIN_GENRES, type MainGenre } from "../config/genres";
import type { HungarianSongMode } from "../types/song";
import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";
import { isAnyGenreRequest } from "./songGenreService";

/**
 * How a requested genre is understood before songs are generated. Lets any
 * culture-bound genre (mulatós, magyar nóta, lakodalmas, K-pop, reggaeton,
 * ...) override the Hungarian/international ratio without a hand-kept list.
 */
export type GenreInterpretation = {
  /** The request as the player meant it, e.g. "rap és pop" for "rapésput". */
  understoodAs: string;
  /** What songs fit, in English, given to the song list prompt. */
  description: string;
  mainGenres: MainGenre[];
  /** Set when the genre only exists in Hungarian or only in foreign music. */
  requiredOrigin: "hungarian" | "foreign" | null;
};

const INTERPRETATION_MAX_TOTAL_MS = 6000;
const cache = new Map<string, GenreInterpretation>();

export async function interpretGenreRequest(
  genre: string,
): Promise<GenreInterpretation | null> {
  const trimmedGenre = genre.trim();

  if (!trimmedGenre || isAnyGenreRequest(trimmedGenre)) {
    return null;
  }

  const cacheKey = trimmedGenre.toLocaleLowerCase("hu-HU");
  const cached = cache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const prompt = `
A player of a Hungarian voice-controlled music quiz requested this genre: "${trimmedGenre}"
The request may come from speech recognition, so it can be misheard or written together (e.g. "rapésput" = "rap és pop"). It can be Hungarian or English.

Interpret it the way Hungarian music listeners understand the term, then answer:
- "understoodAs": the request as the player meant it.
- "description": one or two English sentences telling a music curator which songs fit, with 3-5 typical example artists. Be specific for local genres: in Hungary "mulatós" means modern Hungarian party and wedding pop (e.g. Mc Hawer & Tekknő, Bódi Guszti, Nótár Mary, Kis Grófo), not international party hits.
- "mainGenres": the closest of these main genres: ${MAIN_GENRES.join(", ")}.
- "requiredOrigin": "hungarian" if fitting songs exist only in Hungarian music (mulatós, magyar nóta, lakodalmas, operett in the Hungarian sense, "magyar ..." requests); "foreign" if the genre exists only outside Hungary (e.g. K-pop, reggaeton, J-pop); null if songs of this genre exist both in Hungarian and international music (e.g. rock, pop, hip-hop).

Return only a JSON object.`;

  const response = await generateTextWithFallback({
    contents: prompt,
    fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
    maxTotalMs: INTERPRETATION_MAX_TOTAL_MS,
    retryDelayMs: 500,
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          understoodAs: { type: "string" },
          description: { type: "string" },
          mainGenres: {
            type: "array",
            items: { type: "string", enum: [...MAIN_GENRES] },
          },
          requiredOrigin: {
            type: ["string", "null"],
            enum: ["hungarian", "foreign", null],
          },
        },
        required: ["understoodAs", "description", "mainGenres", "requiredOrigin"],
      },
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse(response.text ?? "{}") as Record<string, unknown>;
  const interpretation: GenreInterpretation = {
    understoodAs:
      typeof parsed.understoodAs === "string" ? parsed.understoodAs : trimmedGenre,
    description: typeof parsed.description === "string" ? parsed.description : "",
    mainGenres: Array.isArray(parsed.mainGenres)
      ? parsed.mainGenres.filter((value): value is MainGenre =>
          (MAIN_GENRES as readonly string[]).includes(value as string),
        )
      : [],
    requiredOrigin:
      parsed.requiredOrigin === "hungarian" || parsed.requiredOrigin === "foreign"
        ? parsed.requiredOrigin
        : null,
  };

  cache.set(cacheKey, interpretation);

  return interpretation;
}

/** The song mode for one game: a culture-bound genre wins over the setting. */
export function getEffectiveHungarianSongMode(
  mode: HungarianSongMode,
  interpretation: GenreInterpretation | null,
): HungarianSongMode {
  if (interpretation?.requiredOrigin === "hungarian") {
    return "hungarian_only";
  }

  if (interpretation?.requiredOrigin === "foreign") {
    return "foreign_only";
  }

  return mode;
}

/** Whether a song's origin fits the effective mode; unknown origin passes. */
export function matchesSongOrigin(
  originCountry: string | null | undefined,
  mode: HungarianSongMode,
): boolean {
  if (!originCountry || mode === "mixed") {
    return true;
  }

  return mode === "hungarian_only"
    ? originCountry === "HU"
    : originCountry !== "HU";
}
