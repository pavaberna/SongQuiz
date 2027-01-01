import { buildAnswerAudioListenPrompt } from "../prompts/answerAudioJudgePrompt";
import { buildAnswerJudgePrompt } from "../prompts/answerJudgePrompt";
import { ThinkingLevel } from "@google/genai";
import {
  answerAudioListenResponseSchema,
  answerJudgeResponseSchema,
} from "../schemas/answerJudgeSchema";
import {
  AnswerAudio,
  JudgeSongAnswerFromAudioParams,
  JudgeSongAnswerParams,
  JudgeSongAnswerResult,
} from "../types/answer";

import {
  containsEveryRequiredWord,
  normalizeAnswerWords,
} from "../utils/answerWords";
import { getCoreTitle, getMainArtist } from "../utils/trackIdentity";
import {
  saysWholeTitle,
  soundsLikeArtist,
  soundsLikeTitle,
} from "../utils/soundsLike";
import { isQuotedFromAnswer } from "./answerEvidenceService";
import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";

const JUDGE_RETRY_DELAY_MS = 500;
const JUDGE_ATTEMPT_TIMEOUT_MS = 4000;
const JUDGE_MAX_TOTAL_MS = 8000;
const AUDIO_JUDGE_MAX_TOTAL_MS = 6000;

export async function judgeSongAnswer(
  params: JudgeSongAnswerParams,
): Promise<JudgeSongAnswerResult> {
  const startedAt = performance.now();
  const exactResult = judgeExactAnswer(params);

  if (exactResult !== null) {
    const durationMs = Math.round(performance.now() - startedAt);
    console.info(`[timing] answer judge total=${durationMs}ms source=local`);
    return { ...exactResult, model: "local", durationMs };
  }

  const prompt = buildAnswerJudgePrompt(params);

  const response = await generateTextWithFallback({
    contents: prompt,
    fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
    attemptTimeoutMs: JUDGE_ATTEMPT_TIMEOUT_MS,
    maxTotalMs: JUDGE_MAX_TOTAL_MS,
    retryDelayMs: JUDGE_RETRY_DELAY_MS,
    config: {
      maxOutputTokens: 300,
      responseJsonSchema: answerJudgeResponseSchema,
      responseMimeType: "application/json",
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
    },
  });
  const durationMs = Math.round(performance.now() - startedAt);
  const result = parseJudgeResponse(response.text, params);

  console.info(`[timing] answer judge total=${durationMs}ms source=gemini`);

  return { ...result, model: response.model, durationMs };
}

export async function listenToAnswer(
  audio: AnswerAudio,
): Promise<{ heardText: string; model: string }> {
  const response = await generateTextWithFallback({
    contents: [
      {
        role: "user",
        parts: [
          { text: buildAnswerAudioListenPrompt() },
          {
            inlineData: {
              data: audio.buffer.toString("base64"),
              mimeType: audio.mimeType,
            },
          },
        ],
      },
    ],
    attemptTimeoutMs: JUDGE_ATTEMPT_TIMEOUT_MS,
    fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
    maxTotalMs: AUDIO_JUDGE_MAX_TOTAL_MS,
    retryDelayMs: JUDGE_RETRY_DELAY_MS,
    config: {
      maxOutputTokens: 200,
      responseJsonSchema: answerAudioListenResponseSchema,
      responseMimeType: "application/json",
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
    },
  });

  return { heardText: readHeardText(response.text), model: response.model };
}

export async function judgeSongAnswerFromAudio(
  params: JudgeSongAnswerFromAudioParams,
): Promise<JudgeSongAnswerResult> {
  const startedAt = performance.now();
  const { heardText, model } = await listenToAnswer({
    buffer: params.audio,
    mimeType: params.audioMimeType,
  });
  const noPoints = (reason: string): JudgeSongAnswerResult => ({
    artistCorrect: false,
    titleCorrect: false,
    perfectMatch: false,
    reason,
    source: "gemini_audio",
    model,
    durationMs: Math.round(performance.now() - startedAt),
  });

  if (heardText === "") {
    return noPoints('Heard: "". Nothing audible.');
  }

  if (
    normalizeAnswerWords(heardText).join(" ") ===
    normalizeAnswerWords(params.transcript).join(" ")
  ) {
    return noPoints(`Heard: "${heardText}". Same as the transcript.`);
  }

  const judged =
    (params.titleOnly
      ? judgeTitleOnlyLocally(heardText, params.correctTitle)
      : null) ??
    (await judgeSongAnswer({
      playerAnswer: heardText,
      correctArtist: params.correctArtist,
      correctTitle: params.correctTitle,
      titleOnly: params.titleOnly,
    }));
  const durationMs = Math.round(performance.now() - startedAt);

  console.info(
    `[timing] audio answer judge total=${durationMs}ms model=${model} artist=${judged.artistCorrect} title=${judged.titleCorrect} perfect=${judged.perfectMatch}`,
  );

  return {
    ...judged,
    reason: `Heard: "${heardText}". ${judged.reason}`,
    source: "gemini_audio",
    model: `${model} + ${judged.model ?? "local"}`,
    durationMs,
  };
}

function readHeardText(responseText: string | undefined): string {
  try {
    const parsed = JSON.parse(responseText ?? "{}") as Record<string, unknown>;

    return typeof parsed.heardText === "string" ? parsed.heardText.trim() : "";
  } catch {
    return "";
  }
}

export function mergeJudgeResults(
  textResult: JudgeSongAnswerResult,
  audioResult: JudgeSongAnswerResult,
): JudgeSongAnswerResult {
  const merged: JudgeSongAnswerResult = {
    artistCorrect: textResult.artistCorrect || audioResult.artistCorrect,
    titleCorrect: textResult.titleCorrect || audioResult.titleCorrect,
    perfectMatch: textResult.perfectMatch || audioResult.perfectMatch,
    reason: textResult.reason,
    source: textResult.source,
    audioReason: audioResult.reason,
  };

  if (calculateAnswerPoints(merged) > calculateAnswerPoints(textResult)) {
    merged.source = "gemini_audio";
  }

  return merged;
}

function parseJudgeResponse(
  responseText: string | undefined,
  params: JudgeSongAnswerParams,
): JudgeSongAnswerResult {
  const rawText = responseText?.trim();
  if (!rawText) {
    throw new Error("No response from Gemini API.");
  }

  const jsonText = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  const parsed = JSON.parse(jsonText) as Record<string, unknown>;

  if (
    typeof parsed.artistQuote !== "string" ||
    typeof parsed.titleQuote !== "string" ||
    typeof parsed.artistCorrect !== "boolean" ||
    typeof parsed.titleCorrect !== "boolean" ||
    typeof parsed.fullArtistMatch !== "boolean" ||
    typeof parsed.fullTitleMatch !== "boolean" ||
    typeof parsed.reason !== "string"
  ) {
    throw new Error("Invalid answer judge response from Gemini.");
  }

  const claimsArtist = parsed.artistCorrect || parsed.fullArtistMatch;
  const claimsTitle = parsed.titleCorrect || parsed.fullTitleMatch;
  const artistSound = soundsLikeArtist(
    params.playerAnswer,
    params.correctArtist,
  );
  const titleSound = soundsLikeTitle(params.playerAnswer, params.correctTitle);
  const artistCorrect =
    claimsArtist &&
    artistSound !== "none" &&
    isQuotedFromAnswer(
      parsed.artistQuote,
      params.playerAnswer,
      params.correctArtist,
    );
  const titleCorrect =
    claimsTitle &&
    titleSound !== "none" &&
    (!params.titleOnly ||
      (saysWholeTitle(params.playerAnswer, params.correctTitle) ??
        parsed.fullTitleMatch)) &&
    isQuotedFromAnswer(
      parsed.titleQuote,
      params.playerAnswer,
      params.correctTitle,
    );
  const rejectedQuotes = [
    ...(claimsArtist && !artistCorrect
      ? [`artist "${parsed.artistQuote}"`]
      : []),
    ...(claimsTitle && !titleCorrect ? [`title "${parsed.titleQuote}"`] : []),
  ];

  return {
    artistCorrect,
    titleCorrect,
    perfectMatch:
      artistCorrect &&
      titleCorrect &&
      parsed.fullArtistMatch &&
      parsed.fullTitleMatch &&
      artistSound === "full" &&
      titleSound === "full",
    reason:
      rejectedQuotes.length > 0
        ? `Rejected quote: ${rejectedQuotes.join(", ")}. ${parsed.reason}`
        : parsed.reason,
    source: "gemini_text",
  };
}

export const ARTIST_MODE_TITLE_POINTS = 10;

export function calculateTitleOnlyPoints(result: JudgeSongAnswerResult): number {
  return result.titleCorrect ? ARTIST_MODE_TITLE_POINTS : 0;
}

export function toTitleOnlyResult(
  result: JudgeSongAnswerResult,
): JudgeSongAnswerResult {
  return { ...result, perfectMatch: result.titleCorrect };
}

export function judgeTitleOnlyLocally(
  playerAnswer: string,
  correctTitle: string,
): JudgeSongAnswerResult | null {
  const titleWords = normalizeAnswerWords(correctTitle);

  if (
    titleWords.length === 0 ||
    !containsEveryRequiredWord(normalizeAnswerWords(playerAnswer), titleWords)
  ) {
    return null;
  }

  return {
    artistCorrect: false,
    titleCorrect: true,
    perfectMatch: true,
    reason: "Title matched locally.",
    source: "local",
    model: "local",
    durationMs: 0,
  };
}

export function judgeAnswerOffline(
  params: JudgeSongAnswerParams,
): JudgeSongAnswerResult {
  const playerWords = normalizeAnswerWords(params.playerAnswer);
  const contains = (text: string): boolean => {
    const words = normalizeAnswerWords(text);

    return words.length > 0 && containsEveryRequiredWord(playerWords, words);
  };

  return {
    artistCorrect:
      !params.titleOnly && contains(getMainArtist(params.correctArtist)),
    titleCorrect: contains(getCoreTitle(params.correctTitle)),
    perfectMatch: false,
    reason: "Gemini was not available, only exact words were matched.",
    source: "local",
    model: "local",
    durationMs: 0,
  };
}

export function calculateAnswerPoints(result: JudgeSongAnswerResult): number {
  let score: number = 0;
  if (result.perfectMatch) score += 25;
  else if (result.artistCorrect && result.titleCorrect) score += 20;
  else if (result.artistCorrect || result.titleCorrect) score += 10;

  return score;
}

function judgeExactAnswer(
  params: JudgeSongAnswerParams,
): JudgeSongAnswerResult | null {
  const playerWords = normalizeAnswerWords(params.playerAnswer);
  const normalizedArtistWords = normalizeAnswerWords(params.correctArtist);
  const artistWords = normalizedArtistWords.filter(
    (word, index) =>
      !isArtistConnector(word, index, normalizedArtistWords.length),
  );
  const titleWords = normalizeAnswerWords(params.correctTitle);

  if (!containsEveryRequiredWord(playerWords, [...artistWords, ...titleWords])) {
    return null;
  }

  return {
    artistCorrect: true,
    titleCorrect: true,
    perfectMatch: true,
    reason: "Full artist and title matched locally.",
    source: "local",
  };
}

function isArtistConnector(
  word: string,
  index: number,
  wordCount: number,
): boolean {
  if (index === 0 || index === wordCount - 1) {
    return false;
  }

  return ["and", "es", "feat", "featuring", "ft", "x"].includes(word);
}
