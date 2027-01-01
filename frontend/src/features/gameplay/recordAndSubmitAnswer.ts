import { transcribeAudio } from "../../api/speechApi";
import { recordAudio } from "../../audio/recordAudio";
import {
  ANSWER_MAXIMUM_RECORDING_MS,
  ANSWER_MICROPHONE_ATTEMPTS,
  ANSWER_SILENCE_AFTER_SPEECH_MS,
  INITIAL_SPEECH_TIMEOUT_MS,
  MIN_AUDIBLE_BYTES_PER_SECOND,
} from "../../config/audioRecording";
import { ANSWER_UNREADABLE_ATTEMPTS } from "../../config/answerSubmission";
import type {
  PendingAnswer,
  SubmitAudioAnswerResponse,
} from "../../types/answer";
import type { AudioRecordingResult } from "../../types/audio";
import type { GameLanguage } from "../../types/language";
import {
  isUnreadableRecordingError,
  submitPendingAnswer,
} from "./submitPendingAnswer";

export type AnswerRetryReason = "microphone" | "recording";

type RecordAndSubmitAnswerOptions = {
  language: GameLanguage;
  onAnswerRecorded: (answer: PendingAnswer | null) => void;
  onAnswerRetry: (reason: AnswerRetryReason) => Promise<void>;
  onSubmitRetry: () => void;
  pendingAnswer?: PendingAnswer;
  signal: AbortSignal;
};

export class MicrophoneSilentError extends Error {
  constructor(microphoneLabel: string) {
    super(`The microphone gave no signal (${microphoneLabel || "unknown"}).`);
    this.name = "MicrophoneSilentError";
  }
}

export class UnreadableRecordingError extends Error {
  constructor() {
    super("The recording could not be read.");
    this.name = "UnreadableRecordingError";
  }
}

function describeDevice(): string {
  const userAgent = navigator.userAgent;
  const os = /Android/i.test(userAgent)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(userAgent)
      ? "iOS"
      : /Windows/i.test(userAgent)
        ? "Windows"
        : /Mac OS/i.test(userAgent)
          ? "macOS"
          : /Linux/i.test(userAgent)
            ? "Linux"
            : "other OS";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /SamsungBrowser/.test(userAgent)
      ? "Samsung Internet"
      : /CriOS|Chrome\//.test(userAgent)
        ? "Chrome"
        : /FxiOS|Firefox\//.test(userAgent)
          ? "Firefox"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "other browser";
  const input = window.matchMedia("(hover: none) and (pointer: coarse)").matches
    ? "touch"
    : "desktop";

  return `${input} ${os} ${browser}`;
}

async function containsUndetectedSpeech(
  { audio, diagnostics }: AudioRecordingResult,
  language: GameLanguage,
  signal: AbortSignal,
): Promise<boolean> {
  if (audio === null) {
    return false;
  }

  if (diagnostics.inputSilent) {
    const bytesPerSecond =
      (diagnostics.audioBytes / Math.max(diagnostics.recordingMs, 1)) * 1000;

    if (bytesPerSecond < MIN_AUDIBLE_BYTES_PER_SECOND) {
      return false;
    }
  } else if (!diagnostics.earlySound && !diagnostics.unclearSound) {
    return false;
  }

  try {
    const transcript = await transcribeAudio(audio, {
      context: "song_answer",
      language,
      signal,
    });

    return transcript.trim() !== "";
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }

    return !diagnostics.inputSilent;
  }
}

export async function recordAndSubmitAnswer({
  language,
  onAnswerRecorded,
  onAnswerRetry,
  onSubmitRetry,
  pendingAnswer,
  signal,
}: RecordAndSubmitAnswerOptions): Promise<SubmitAudioAnswerResponse> {
  let answer = pendingAnswer;
  let silentAttempts = 0;
  let unreadableAttempts = 0;

  for (let attempt = 1; ; attempt++) {
    if (!answer) {
      const recording = await recordAudio({
        initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
        maximumDurationMs: ANSWER_MAXIMUM_RECORDING_MS,
        playMicrophoneOffSound: false,
        signal,
        silenceAfterSpeechMs: ANSWER_SILENCE_AFTER_SPEECH_MS,
      });
      const hasAnswer =
        recording.audio !== null &&
        (recording.speechDetected ||
          (await containsUndetectedSpeech(recording, language, signal)));

      if (!hasAnswer && recording.diagnostics.inputSilent) {
        silentAttempts++;

        if (silentAttempts >= ANSWER_MICROPHONE_ATTEMPTS) {
          throw new MicrophoneSilentError(
            recording.diagnostics.microphoneLabel,
          );
        }

        await onAnswerRetry("microphone");
        continue;
      }

      answer = {
        audio: hasAnswer ? recording.audio : null,
        recording: {
          ...recording.diagnostics,
          attempt,
          device: describeDevice(),
        },
      };
      onAnswerRecorded(answer);
    }

    try {
      return await submitPendingAnswer(answer, onSubmitRetry, signal);
    } catch (error) {
      if (signal.aborted || !isUnreadableRecordingError(error)) {
        throw error;
      }

      answer = undefined;
      onAnswerRecorded(null);
      unreadableAttempts++;

      if (unreadableAttempts >= ANSWER_UNREADABLE_ATTEMPTS) {
        throw new UnreadableRecordingError();
      }

      await onAnswerRetry("recording");
    }
  }
}
