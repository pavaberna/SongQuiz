import OpenAI, { toFile } from "openai";

import { getTranscriptionPrompt } from "../prompts/transcriptionPrompt";
import type { TranscriptionOptions, UploadedAudioFile } from "../types/speech";

export const SPEECH_TO_TEXT_MODEL =
  process.env.SPEECH_TO_TEXT_MODEL?.trim() || "gpt-4o-transcribe";

export async function transcribeAudio(
  file: UploadedAudioFile,
  options: TranscriptionOptions,
): Promise<string> {
  const startedAt = performance.now();
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is missing.");
  }

  const client = new OpenAI({ apiKey });

  const audioFile = await toFile(file.buffer, file.originalname, {
    type: file.mimetype,
  });

  const languageOptions =
    options.context === "song_answer"
      ? {}
      : { language: options.language };

  const prompt = getTranscriptionPrompt(options.language, options.context);
  const transcription = await client.audio.transcriptions.create({
    file: audioFile,
    ...languageOptions,
    model: SPEECH_TO_TEXT_MODEL,
    prompt,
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

/**
 * On silence or noise the model writes back its prompt, whole or in part
 * (tested 2026-12-22). Every prompt starts with "Song Quiz", and a real
 * answer never repeats six prompt words in a row.
 */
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
