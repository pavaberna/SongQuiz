import type {
  CurrentGameSession,
  GameRound,
  PrepareGameSessionResponse,
  StartRoundResponse,
} from "../types/game";
import type { GameSummaryResponse } from "../types/gameSummary";
import { API_BASE_URL } from "./apiConfig";
import { readApiError } from "./apiError";
import { PREPARATION_TIMEOUT_MS } from "../config/connection";
import { apiFetch } from "./apiFetch";
import { fetchWithTimeout } from "./fetchWithTimeout";

export async function prepareGameSession(
  enrichmentLimit: number,
  requestId: string,
  signal?: AbortSignal,
): Promise<PrepareGameSessionResponse> {
  const url = new URL("/api/dev/prepare-game-session", API_BASE_URL);

  const response = await fetchWithTimeout(
    url,
    {
      body: JSON.stringify({ enrichmentLimit, requestId }),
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
      `Game preparation failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as PrepareGameSessionResponse;

  if (typeof data.ready !== "boolean") {
    throw new Error("The game preparation response is invalid.");
  }

  return data;
}

export async function startRound(
  signal?: AbortSignal,
): Promise<StartRoundResponse> {
  const url = new URL("/api/dev/start-round", API_BASE_URL);

  const response = await apiFetch(url, {
    method: "POST",
    signal,
  });

  if (!response.ok) {
    throw await readApiError(
      response,
      `Starting the round failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as StartRoundResponse;

  if (typeof data?.session?.id !== "string") {
    throw new Error("The start round response is invalid.");
  }

  return data;
}

export async function replaceUnplayableSong(
  youtubeId: string,
  errorCode: number,
  signal: AbortSignal,
): Promise<GameRound | null> {
  const url = new URL("/api/dev/replace-unplayable-song", API_BASE_URL);

  const response = await apiFetch(url, {
    body: JSON.stringify({ errorCode, youtubeId }),
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
    signal,
  });

  if (!response.ok) {
    throw await readApiError(
      response,
      `Replacing the song failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as Pick<StartRoundResponse, "session">;

  if (typeof data?.session?.id !== "string") {
    throw new Error("The song replacement response is invalid.");
  }

  return data.session.currentRound;
}

export async function getGameSummary(): Promise<GameSummaryResponse> {
  const url = new URL("/api/dev/game-summary", API_BASE_URL);

  const response = await apiFetch(url, {
    method: "GET",
  });

  if (!response.ok) {
    throw await readApiError(response, "no game summary response");
  }

  const data = (await response.json()) as GameSummaryResponse;

  if (
    !Array.isArray(data?.summary?.leaderboard) ||
    data?.voice?.key !== "game_summary"
  ) {
    throw new Error("The game summary response is invalid.");
  }

  return data;
}

export async function getCurrentGameSession(): Promise<CurrentGameSession | null> {
  const url = new URL("/api/dev/current-game-session", API_BASE_URL);
  const response = await apiFetch(url);

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await readApiError(
      response,
      `Loading the current game failed with status ${response.status}.`,
    );
  }

  return (await response.json()) as CurrentGameSession;
}
