import type { GenerateSongRequest, GenerateSongResponse } from "../types/song";
import { API_BASE_URL } from "./apiConfig";
import { readApiError } from "./apiError";
import { PREPARATION_TIMEOUT_MS } from "../config/connection";
import { apiFetch } from "./apiFetch";
import { fetchWithTimeout } from "./fetchWithTimeout";

export async function generateSongs(
  request: GenerateSongRequest,
  requestId: string,
  signal?: AbortSignal,
): Promise<GenerateSongResponse> {
  const url = new URL("/api/dev/gemini-songs", API_BASE_URL);

  const response = await fetchWithTimeout(
    url,
    {
      body: JSON.stringify({ ...request, requestId }),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
      signal,
    },
    PREPARATION_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw await readApiError(
      response,
      `Song generation failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as GenerateSongResponse;

  if (typeof data.count !== "number" || typeof data.file !== "string") {
    throw new Error("The song generation response is invalid.");
  }

  return data;
}

export async function interpretArtist(
  artist: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const url = new URL("/api/dev/interpret-artist", API_BASE_URL);

  const response = await apiFetch(url, {
    body: JSON.stringify({ artist }),
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
    signal,
  });

  if (!response.ok) {
    throw await readApiError(
      response,
      `Artist lookup failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as { artist: string | null };

  return typeof data.artist === "string" && data.artist ? data.artist : null;
}
