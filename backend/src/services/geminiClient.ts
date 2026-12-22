import { GoogleGenAI } from "@google/genai";
import type { ContentListUnion, GenerateContentConfig } from "@google/genai";

import { AppError, toGeminiError } from "../utils/appError";

export const GEMINI_PRIMARY_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";

export const GEMINI_SONG_LIST_FALLBACK_MODEL =
  process.env.GEMINI_SONG_LIST_FALLBACK_MODEL?.trim() || "gemini-3.6-flash";

export const GEMINI_LIGHT_FALLBACK_MODEL =
  process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite";

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
]);

type GenerateWithFallbackParams = {
  config?: GenerateContentConfig;
  contents: ContentListUnion;
  fallbackModel: string;
  /** Wait before the single retry on the same model. */
  retryDelayMs?: number;
  /** No new attempt starts after this much time has passed. */
  maxTotalMs?: number;
  primaryModel?: string;
};

export type GeminiTextResult = {
  model: string;
  text: string | undefined;
};

function getErrorStatus(error: unknown): number | undefined {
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

  // The SDK may only expose the HTTP status inside the message JSON.
  const message = error instanceof Error ? error.message : "";
  const match = /"code"\s*:\s*(\d{3})/.exec(message);

  return match ? Number(match[1]) : undefined;
}

function isRetryableError(error: unknown): boolean {
  const status = getErrorStatus(error);

  if (status !== undefined) {
    return RETRYABLE_STATUS_CODES.has(status);
  }

  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  const networkCode =
    typeof cause?.code === "string"
      ? cause.code
      : (error as { code?: unknown } | null)?.code;

  if (typeof networkCode === "string") {
    return RETRYABLE_NETWORK_CODES.has(networkCode);
  }

  return error instanceof TypeError && /fetch failed/i.test(error.message);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Calls Gemini with one retry on the primary model, then one retry on the
 * fallback model. Only transient errors (503, 429, 5xx, network) are retried.
 */
export async function generateTextWithFallback({
  config,
  contents,
  fallbackModel,
  maxTotalMs = Number.POSITIVE_INFINITY,
  primaryModel = GEMINI_PRIMARY_MODEL,
  retryDelayMs = 1000,
}: GenerateWithFallbackParams): Promise<GeminiTextResult> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new AppError("gemini_auth", "GEMINI_API_KEY is missing.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const attempts = [
    primaryModel,
    primaryModel,
    fallbackModel,
    fallbackModel,
  ];
  const startedAt = performance.now();
  let lastError: unknown;

  for (let index = 0; index < attempts.length; index++) {
    const model = attempts[index];

    if (index > 0 && performance.now() - startedAt >= maxTotalMs) {
      break;
    }

    try {
      const response = await ai.models.generateContent({
        config,
        contents,
        model,
      });

      if (index > 0) {
        console.warn(`Gemini request succeeded with ${model} after retry.`);
      }

      return { model, text: response.text };
    } catch (error) {
      lastError = error;

      if (!isRetryableError(error)) {
        throw toGeminiError(error);
      }

      console.warn(
        `Gemini ${model} failed (attempt ${index + 1}/${attempts.length}): ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}`,
      );

      const isLastAttempt = index === attempts.length - 1;

      if (!isLastAttempt) {
        await wait(retryDelayMs);
      }
    }
  }

  throw toGeminiError(lastError);
}
