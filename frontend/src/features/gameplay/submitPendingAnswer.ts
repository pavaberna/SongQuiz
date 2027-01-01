import { submitAudioAnswer, submitSkippedAnswer } from "../../api/answerApi";
import { ApiError } from "../../api/apiError";
import { getErrorCode } from "../../utils/errorMessages";
import {
  ANSWER_SUBMIT_ATTEMPTS,
  ANSWER_SUBMIT_RETRY_DELAY_MS,
} from "../../config/answerSubmission";
import { wait } from "../../utils/wait";
import type {
  PendingAnswer,
  SubmitAudioAnswerResponse,
} from "../../types/answer";

export class AnswerNotScoredError extends Error {
  constructor(cause: unknown) {
    super(
      `The answer could not be scored: ${cause instanceof Error ? cause.message : "unknown error"}`,
    );
    this.name = "AnswerNotScoredError";
  }
}

export function isUnreadableRecordingError(error: unknown): boolean {
  return error instanceof ApiError && error.code === "audio_unreadable";
}

export async function submitPendingAnswer(
  answer: PendingAnswer,
  onRetry: () => void,
  signal: AbortSignal,
): Promise<SubmitAudioAnswerResponse> {
  for (let attempt = 1; ; attempt++) {
    try {
      if (answer.audio === null) {
        return await submitSkippedAnswer(signal, answer.recording);
      }

      return await submitAudioAnswer(
        answer.audio,
        signal,
        answer.recording,
        answer.hasFailed ? "always" : attempt > 1 ? "matched" : undefined,
      );
    } catch (error) {
      if (
        signal.aborted ||
        isUnreadableRecordingError(error) ||
        getErrorCode(error) === "game_replaced"
      ) {
        throw error;
      }

      if (attempt >= ANSWER_SUBMIT_ATTEMPTS) {
        answer.hasFailed = true;
        throw new AnswerNotScoredError(error);
      }

      console.warn("Submitting the answer failed, trying again.", error);
      onRetry();
      await wait(ANSWER_SUBMIT_RETRY_DELAY_MS, signal);
    }
  }
}
