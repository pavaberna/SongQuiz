import { buildSongMetadataCorrectionPrompt } from "../prompts/songMetadataCorrectionPrompt";
import { songMetadataCorrectionSchema } from "../schemas/songMetadataCorrectionSchema";
import type {
  FindYoutubeVideoParams,
  YoutubeVideoMatch,
} from "../types/youtube";

import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";

export async function correctSongMetadata(
  song: FindYoutubeVideoParams,
  video: YoutubeVideoMatch,
): Promise<FindYoutubeVideoParams> {
  const prompt = buildSongMetadataCorrectionPrompt(song, video);

  const response = await generateTextWithFallback({
    contents: prompt,
    fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
    config: {
      responseJsonSchema: songMetadataCorrectionSchema,
      responseMimeType: "application/json",
    },
  });

  const rawText = response.text?.trim();

  if (!rawText) {
    throw new Error("No song metadata correction response from Gemini.");
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;

  if (
    typeof parsed.artist !== "string" ||
    typeof parsed.title !== "string" ||
    parsed.artist.trim() === "" ||
    parsed.title.trim() === ""
  ) {
    throw new Error("Invalid song metadata correction response from Gemini.");
  }

  return {
    artist: parsed.artist.trim(),
    title: parsed.title.trim(),
  };
}
