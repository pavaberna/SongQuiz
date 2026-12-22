import { ThinkingLevel } from "@google/genai";

import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";

/**
 * Turns a spoken or typed artist request into the artist's real name, for
 * the artist game mode. Speech recognition often misspells names ("belga"
 * for "Bëlga", "bongor zenéi" for "Bongor"), so the name is checked first.
 */
export type ArtistInterpretation = {
  /** The artist's name as it appears on releases, e.g. "Bëlga". */
  artist: string;
  /** ISO 3166-1 alpha-2 country of the artist, e.g. "HU". */
  originCountry: string | null;
};

const INTERPRETATION_MAX_TOTAL_MS = 15000;
const cache = new Map<string, ArtistInterpretation | null>();

export async function interpretArtistRequest(
  request: string,
): Promise<ArtistInterpretation | null> {
  const trimmedRequest = request.trim();

  if (!trimmedRequest) {
    return null;
  }

  const cacheKey = trimmedRequest.toLocaleLowerCase("hu-HU");

  if (cache.has(cacheKey)) {
    return cache.get(cacheKey) ?? null;
  }

  // Knowledge first; web search only for artists the model does not know,
  // since every search query is billed.
  const interpretation =
    (await askForArtist(trimmedRequest, false)) ??
    (await askForArtist(trimmedRequest, true));

  cache.set(cacheKey, interpretation);

  return interpretation;
}

async function askForArtist(
  request: string,
  useWebSearch: boolean,
): Promise<ArtistInterpretation | null> {
  const prompt = `
A player of a Hungarian voice-controlled music quiz wants to hear the songs of one music artist (singer, band, rapper or DJ). They asked for: "${request}"
The request may come from speech recognition, so the name can be misheard, misspelled, written without its special characters, or wrapped in extra words (e.g. "bongor zenéi" = Bongor, "belga számok" = Bëlga, "a kvín" = Queen). It can be Hungarian or English.
${useWebSearch ? "Use Google Search to find the artist if you do not know them." : ""}

Answer:
- "found": true only if a real artist with released songs matches the request. Hungarian artists are just as likely as international ones.
- "artist": the artist's name exactly as it appears on their releases, with its special characters.
- "originCountry": ISO 3166-1 alpha-2 code of the artist's country, e.g. "HU", "US", "GB".

Return only a JSON object.`;

  try {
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
            found: { type: "boolean" },
            artist: { type: "string" },
            originCountry: { type: "string" },
          },
          required: ["found", "artist", "originCountry"],
        },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        ...(useWebSearch ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });

    const parsed = JSON.parse(response.text ?? "{}") as Record<string, unknown>;

    if (
      parsed.found !== true ||
      typeof parsed.artist !== "string" ||
      !parsed.artist.trim()
    ) {
      return null;
    }

    return {
      artist: parsed.artist.trim(),
      originCountry:
        typeof parsed.originCountry === "string" && parsed.originCountry.trim()
          ? parsed.originCountry.trim().toUpperCase()
          : null,
    };
  } catch (error) {
    console.warn(
      `Artist interpretation${useWebSearch ? " with web search" : ""} failed: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}`,
    );
    return null;
  }
}
