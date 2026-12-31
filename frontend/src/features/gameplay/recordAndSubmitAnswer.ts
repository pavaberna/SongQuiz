import {
  submitAudioAnswer,
  submitSkippedAnswer,
} from "../../api/answerApi";
import { transcribeAudio } from "../../api/speechApi";
import { recordAudio } from "../../audio/recordAudio";
import {
  ANSWER_MAXIMUM_RECORDING_MS,
  ANSWER_MICROPHONE_ATTEMPTS,
  ANSWER_SILENCE_AFTER_SPEECH_MS,
  INITIAL_SPEECH_TIMEOUT_MS,
  MIN_AUDIBLE_BYTES_PER_SECOND,
} from "../../config/audioRecording";
import type { SubmitAudioAnswerResponse } from "../../types/answer";
import type {
  AnswerRecordingInfo,
  AudioRecordingResult,
} from "../../types/audio";
import type { GameLanguage } from "../../types/language";

type RecordAndSubmitAnswerOptions = {
  language: GameLanguage;
  onMicrophoneRetry: () => Promise<void>;
  signal: AbortSignal;
};

export class MicrophoneSilentError extends Error {
  constructor(microphoneLabel: string) {
    super(`The microphone gave no signal (${microphoneLabel || "unknown"}).`);
    this.name = "MicrophoneSilentError";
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
  } else if (!diagnostics.earlySound) {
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
    if (signal.aborted || !diagnostics.inputSilent) {
      throw error;
    }

    return false;
  }
}

export async function recordAndSubmitAnswer({
  language,
  onMicrophoneRetry,
  signal,
}: RecordAndSubmitAnswerOptions): Promise<SubmitAudioAnswerResponse> {
  for (let attempt = 1; ; attempt++) {
    const recording = await recordAudio({
      initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
      maximumDurationMs: ANSWER_MAXIMUM_RECORDING_MS,
      playMicrophoneOffSound: false,
      signal,
      silenceAfterSpeechMs: ANSWER_SILENCE_AFTER_SPEECH_MS,
    });
    const recordingInfo: AnswerRecordingInfo = {
      ...recording.diagnostics,
      attempt,
      device: describeDevice(),
    };

    if (
      recording.audio !== null &&
      (recording.speechDetected ||
        (await containsUndetectedSpeech(recording, language, signal)))
    ) {
      return submitAudioAnswer(recording.audio, signal, recordingInfo);
    }

    if (!recording.diagnostics.inputSilent) {
      return submitSkippedAnswer(signal, recordingInfo);
    }

    if (attempt >= ANSWER_MICROPHONE_ATTEMPTS) {
      throw new MicrophoneSilentError(recording.diagnostics.microphoneLabel);
    }

    await onMicrophoneRetry();
  }
}
