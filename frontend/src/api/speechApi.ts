import type {
  TranscribeAudioOptions,
  TranscriptionResponse,
} from "../types/speech";
import { TRANSCRIPTION_TIMEOUT_MS } from "../config/waiting";
import { getRecordingFileName } from "../audio/recordingFormat";
import { API_BASE_URL } from "./apiConfig";
import { readApiError } from "./apiError";
import { apiFetch } from "./apiFetch";

export async function transcribeAudio(
  audio: Blob,
  options: TranscribeAudioOptions,
): Promise<string> {
  const formData = new FormData();

  formData.append("audio", audio, getRecordingFileName(audio));
  formData.append("context", options.context);
  formData.append("language", options.language);

  const url = new URL("/api/dev/transcribe-audio", API_BASE_URL);

  const response = await apiFetch(
    url,
    {
      body: formData,
      method: "POST",
      signal: options.signal,
    },
    TRANSCRIPTION_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw await readApiError(
      response,
      `Transcription failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as TranscriptionResponse;

  if (typeof data.text !== "string") {
    throw new Error("The transcription response is invalid.");
  }

  return data.text;
}
