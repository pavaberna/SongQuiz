import OpenAI, { APIError, toFile } from "openai";

import { AppError } from "../utils/appError";
import { getTranscriptionPrompt } from "../prompts/transcriptionPrompt";
import type { TranscriptionOptions, UploadedAudioFile } from "../types/speech";

export const SPEECH_TO_TEXT_MODEL =
  process.env.SPEECH_TO_TEXT_MODEL?.trim() || "gpt-4o-transcribe";

const TRANSCRIPTION_TIMEOUT_MS = 7000;
const TRANSCRIPTION_MAX_RETRIES = 1;
const UNREADABLE_AUDIO = /corrupt|unsupported|too short|could not be decoded|invalid file format/i;
const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/webm": "webm",
};

export function getAudioFileName(file: {
  mimetype: string;
  originalname: string;
}): string {
  const extension = AUDIO_EXTENSIONS[file.mimetype.split(";")[0].trim()];

  return extension ? `recording.${extension}` : file.originalname;
}

export function toSpeechToTextError(error: unknown): AppError {
  const message = error instanceof Error ? error.message : "Unknown error";
  const isUnreadable =
    error instanceof APIError &&
    error.status === 400 &&
    UNREADABLE_AUDIO.test(message);

  return new AppError(
    isUnreadable ? "audio_unreadable" : "speech_to_text_error",
    `Speech to text: ${message.slice(0, 500)}`,
  );
}

export async function transcribeAudio(
  file: UploadedAudioFile,
  options: TranscriptionOptions,
): Promise<string> {
  const startedAt = performance.now();
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new AppError(
      "speech_to_text_error",
      "OPENAI_API_KEY is missing.",
    );
  }

  const client = new OpenAI({
    apiKey,
    maxRetries: TRANSCRIPTION_MAX_RETRIES,
    timeout: TRANSCRIPTION_TIMEOUT_MS,
  });

  const audioFile = await toFile(file.buffer, getAudioFileName(file), {
    type: file.mimetype,
  });

  const languageOptions =
    options.context === "song_answer" && options.language !== "hu"
      ? {}
      : { language: options.language };

  const prompt = getTranscriptionPrompt(options.language, options.context);
  const transcription = await client.audio.transcriptions
    .create({
      file: audioFile,
      ...languageOptions,
      model: SPEECH_TO_TEXT_MODEL,
      prompt,
    })
    .catch((error: unknown) => {
      throw toSpeechToTextError(error);
    });

  console.info(
    `[timing] transcription context=${options.context} total=${Math.round(performance.now() - startedAt)}ms`,
  );

  if (isPromptEcho(transcription.text, prompt)) {
    console.warn(
      `Transcription returned its own prompt (context=${options.context}); treating it as no speech.`,
    );
    return "";
  }

  return transcription.text;
}

const PROMPT_ECHO_MIN_WORD_RUN = 6;

function getEchoWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
}

export function isPromptEcho(transcript: string, prompt: string): boolean {
  const transcriptWords = getEchoWords(transcript);

  if (transcriptWords[0] === "song" && transcriptWords[1] === "quiz") {
    return true;
  }

  const promptText = ` ${getEchoWords(prompt).join(" ")} `;

  for (
    let start = 0;
    start + PROMPT_ECHO_MIN_WORD_RUN <= transcriptWords.length;
    start++
  ) {
    const run = transcriptWords
      .slice(start, start + PROMPT_ECHO_MIN_WORD_RUN)
      .join(" ");

    if (promptText.includes(` ${run} `)) {
      return true;
    }
  }

  return false;
}
