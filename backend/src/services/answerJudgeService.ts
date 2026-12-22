import { buildAnswerAudioListenPrompt } from "../prompts/answerAudioJudgePrompt";
import { buildAnswerJudgePrompt } from "../prompts/answerJudgePrompt";
import { ThinkingLevel } from "@google/genai";
import {
  answerAudioListenResponseSchema,
  answerJudgeResponseSchema,
} from "../schemas/answerJudgeSchema";
import {
  JudgeSongAnswerFromAudioParams,
  JudgeSongAnswerParams,
  JudgeSongAnswerResult,
} from "../types/answer";

import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "./geminiClient";

// Players wait for the verdict, so do not retry for long.
const JUDGE_RETRY_DELAY_MS = 500;
const JUDGE_MAX_TOTAL_MS = 8000;
// The audio judge only runs after the text judge, so keep its budget tighter.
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
    maxTotalMs: JUDGE_MAX_TOTAL_MS,
    retryDelayMs: JUDGE_RETRY_DELAY_MS,
    config: {
      maxOutputTokens: 150,
      responseJsonSchema: answerJudgeResponseSchema,
      responseMimeType: "application/json",
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
    },
  });
  const durationMs = Math.round(performance.now() - startedAt);
  const result = parseJudgeResponse(response.text, "gemini_text");

  console.info(`[timing] answer judge total=${durationMs}ms source=gemini`);

  return { ...result, model: response.model, durationMs };
}

/**
 * Second opinion from the recorded audio. Used when the transcript may have
 * dropped or misheard words. The correct answer is never given to the
 * speech-to-text model, only to this judge, which decides but does not write
 * the transcript.
 */
export async function judgeSongAnswerFromAudio(
  params: JudgeSongAnswerFromAudioParams,
): Promise<JudgeSongAnswerResult> {
  const startedAt = performance.now();
  const response = await generateTextWithFallback({
    contents: [
      {
        role: "user",
        parts: [
          { text: buildAnswerAudioListenPrompt() },
          {
            inlineData: {
              data: params.audio.toString("base64"),
              mimeType: params.audioMimeType,
            },
          },
        ],
      },
    ],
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
  const heardText = readHeardText(response.text);
  const noPoints = (reason: string): JudgeSongAnswerResult => ({
    artistCorrect: false,
    titleCorrect: false,
    perfectMatch: false,
    reason,
    source: "gemini_audio",
    model: response.model,
    durationMs: Math.round(performance.now() - startedAt),
  });

  if (heardText === "") {
    return noPoints('Heard: "". Nothing audible.');
  }

  // The text judge already judged these words.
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
    `[timing] audio answer judge total=${durationMs}ms model=${response.model} artist=${judged.artistCorrect} title=${judged.titleCorrect} perfect=${judged.perfectMatch}`,
  );

  return {
    ...judged,
    reason: `Heard: "${heardText}". ${judged.reason}`,
    source: "gemini_audio",
    model: `${response.model} + ${judged.model ?? "local"}`,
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

/**
 * The audio judge can only add what the transcript missed: each field is
 * true if either judge found it.
 */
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
  source: JudgeSongAnswerResult["source"],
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
    typeof parsed.artistCorrect !== "boolean" ||
    typeof parsed.titleCorrect !== "boolean" ||
    typeof parsed.fullArtistMatch !== "boolean" ||
    typeof parsed.fullTitleMatch !== "boolean" ||
    typeof parsed.reason !== "string"
  ) {
    throw new Error("Invalid answer judge response from Gemini.");
  }

  // A perfect match also needs the basic matches, whatever the model says.
  const artistCorrect = parsed.artistCorrect || parsed.fullArtistMatch;
  const titleCorrect = parsed.titleCorrect || parsed.fullTitleMatch;

  return {
    artistCorrect,
    titleCorrect,
    perfectMatch: parsed.fullArtistMatch && parsed.fullTitleMatch,
    reason: parsed.reason,
    source,
  };
}

/** Artist mode: the artist is given, only the title counts. */
export const ARTIST_MODE_TITLE_POINTS = 10;

export function calculateTitleOnlyPoints(result: JudgeSongAnswerResult): number {
  return result.titleCorrect ? ARTIST_MODE_TITLE_POINTS : 0;
}

/**
 * Artist mode verdict: a correct title is all that is asked, so it counts as
 * perfect (no audio second opinion needed, perfect voice feedback).
 */
export function toTitleOnlyResult(
  result: JudgeSongAnswerResult,
): JudgeSongAnswerResult {
  return { ...result, perfectMatch: result.titleCorrect };
}

/** Artist mode: every title word said, so no Gemini call is needed. */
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

function normalizeAnswerWords(text: string): string[] {
  const punctuationMarks = [
    ".",
    ",",
    ":",
    ";",
    "!",
    "?",
    "-",
    "_",
    "/",
    "\\",
    "(",
    ")",
    "[",
    "]",
    "{",
    "}",
    "&",
  ];

  let normalizedText = removeDiacritics(text.trim().toLowerCase());

  for (const mark of punctuationMarks) {
    normalizedText = normalizedText.replaceAll(mark, " ");
  }

  return normalizedText.split(" ").filter(Boolean);
}

function removeDiacritics(text: string): string {
  let result = "";

  for (const character of text.normalize("NFD")) {
    const characterCode = character.charCodeAt(0);
    const isCombiningMark = characterCode >= 0x0300 && characterCode <= 0x036f;

    if (!isCombiningMark) {
      result += character;
    }
  }

  return result;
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

function containsEveryRequiredWord(
  spokenWords: string[],
  requiredWords: string[],
): boolean {
  const remainingSpokenWords = [...spokenWords];

  for (const requiredWord of requiredWords) {
    const matchingWordIndex = remainingSpokenWords.indexOf(requiredWord);

    if (matchingWordIndex === -1) {
      return false;
    }

    remainingSpokenWords.splice(matchingWordIndex, 1);
  }

  return true;
}
