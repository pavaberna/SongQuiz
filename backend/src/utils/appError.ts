import type { Response } from "express";

export type AppErrorCode =
  | "gemini_quota"
  | "gemini_overloaded"
  | "gemini_auth"
  | "gemini_network"
  | "gemini_error"
  | "youtube_quota"
  | "not_enough_songs"
  | "artist_no_songs"
  | "artist_too_few_songs"
  | "audio_unreadable"
  | "speech_to_text_error"
  | "game_replaced"
  | "server_error";

export class AppError extends Error {
  code: AppErrorCode;
  params?: Record<string, string | number>;

  constructor(
    code: AppErrorCode,
    message: string,
    params?: Record<string, string | number>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.params = params;
  }
}

export class GameReplacedError extends AppError {
  constructor() {
    super("game_replaced", "This game has been ended or replaced by a new one.");
    this.name = "GameReplacedError";
  }
}

const GEMINI_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
]);

function getStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const candidate = error as { code?: unknown; status?: unknown };

  if (typeof candidate.code === "number") {
    return candidate.code;
  }

  if (typeof candidate.status === "number") {
    return candidate.status;
  }

  const message = error instanceof Error ? error.message : "";
  const match = /"code"\s*:\s*(\d{3})/.exec(message);

  return match ? Number(match[1]) : undefined;
}

export function classifyGeminiError(error: unknown): AppErrorCode {
  if (error instanceof AppError) {
    return error.code;
  }

  const status = getStatus(error);
  const message = error instanceof Error ? error.message : "";

  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return "gemini_quota";
  }

  if (
    status === 401 ||
    status === 403 ||
    /API key|API_KEY|PERMISSION_DENIED|billing/i.test(message)
  ) {
    return "gemini_auth";
  }

  if (status !== undefined && status >= 500) {
    return "gemini_overloaded";
  }

  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  const networkCode =
    typeof cause?.code === "string"
      ? cause.code
      : (error as { code?: unknown } | null)?.code;

  if (
    (typeof networkCode === "string" && GEMINI_NETWORK_CODES.has(networkCode)) ||
    /fetch failed/i.test(message)
  ) {
    return "gemini_network";
  }

  return "gemini_error";
}

export function toGeminiError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const message = error instanceof Error ? error.message : "Unknown Gemini error.";

  return new AppError(classifyGeminiError(error), `Gemini: ${message.slice(0, 500)}`);
}

export function sendServerError(res: Response, error: unknown): void {
  const message = error instanceof Error ? error.message : "Unknown error";
  const code = error instanceof AppError ? error.code : "server_error";
  const params = error instanceof AppError ? error.params : undefined;

  res.status(error instanceof GameReplacedError ? 409 : 500).json({ error: message, code, ...(params ? { params } : {}) });
}
