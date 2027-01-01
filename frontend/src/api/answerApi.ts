import { ANSWER_SUBMIT_TIMEOUT_MS } from "../config/answerSubmission";
import type {
  OfflineJudging,
  SubmitAudioAnswerResponse,
} from "../types/answer";
import { getRecordingFileName } from "../audio/recordingFormat";
import { API_BASE_URL } from "./apiConfig";
import type { AnswerRecordingInfo } from "../types/audio";
import { readApiError } from "./apiError";
import { apiFetch } from "./apiFetch";

export async function submitAudioAnswer(
  audio: Blob,
  signal?: AbortSignal,
  recording?: AnswerRecordingInfo,
  offlineJudging?: OfflineJudging,
): Promise<SubmitAudioAnswerResponse> {
  const startedAt = performance.now();
  const formData = new FormData();

  formData.append("audio", audio, getRecordingFileName(audio));

  if (recording) {
    formData.append("recording", JSON.stringify(recording));
  }

  if (offlineJudging) {
    formData.append("offlineJudging", offlineJudging);
  }

  const url = new URL("/api/dev/submit-audio-answer", API_BASE_URL);

  const response = await apiFetch(
    url,
    { body: formData, method: "POST", signal },
    ANSWER_SUBMIT_TIMEOUT_MS,
  );
  const serverTiming = response.headers.get("Server-Timing");

  console.info(
    `[timing] answer request total=${Math.round(performance.now() - startedAt)}ms${serverTiming ? ` server=${serverTiming}` : ""}`,
  );

  if (!response.ok) {
    throw await readApiError(
      response,
      `Submitting the audio answer failed with status ${response.status}.`,
    );
  }
  const data = (await response.json()) as SubmitAudioAnswerResponse;

  if (
    typeof data.transcript !== "string" ||
    typeof data.result?.pointsAwarded !== "number" ||
    typeof data.voice?.key !== "string"
  ) {
    throw new Error("The audio answer response is invalid.");
  }

  return data;
}

export async function submitSkippedAnswer(
  signal?: AbortSignal,
  recording?: AnswerRecordingInfo,
): Promise<SubmitAudioAnswerResponse> {
  const url = new URL("/api/dev/submit-answer", API_BASE_URL);
  const response = await apiFetch(
    url,
    {
      body: JSON.stringify({
        answer: "pass",
        ...(recording ? { recording } : {}),
      }),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
      signal,
    },
    ANSWER_SUBMIT_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw await readApiError(
      response,
      `Submitting the skipped answer failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as Omit<
    SubmitAudioAnswerResponse,
    "transcript"
  >;

  if (
    typeof data.result?.pointsAwarded !== "number" ||
    typeof data.voice?.key !== "string"
  ) {
    throw new Error("The skipped answer response is invalid.");
  }

  return {
    ...data,
    transcript: "",
  };
}
