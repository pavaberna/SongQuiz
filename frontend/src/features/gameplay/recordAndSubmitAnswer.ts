import {
  submitAudioAnswer,
  submitSkippedAnswer,
} from "../../api/answerApi";
import { recordAudio } from "../../audio/recordAudio";
import {
  ANSWER_MAXIMUM_RECORDING_MS,
  ANSWER_SILENCE_AFTER_SPEECH_MS,
  INITIAL_SPEECH_TIMEOUT_MS,
} from "../../config/audioRecording";
import type { SubmitAudioAnswerResponse } from "../../types/answer";
import type { AnswerRecordingInfo } from "../../types/audio";

/** Short device description for the game log, e.g. "touch Android Chrome". */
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

/**
 * Records the answer and sends it. A microphone opened before the clip ended
 * can be passed in (the caller closes it); otherwise one is opened here.
 */
export async function recordAndSubmitAnswer(
  signal?: AbortSignal,
  stream?: MediaStream,
): Promise<SubmitAudioAnswerResponse> {
  const recording = await recordAudio({
    initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
    maximumDurationMs: ANSWER_MAXIMUM_RECORDING_MS,
    playMicrophoneOffSound: false,
    signal,
    silenceAfterSpeechMs: ANSWER_SILENCE_AFTER_SPEECH_MS,
    stream,
  });
  const recordingInfo: AnswerRecordingInfo = {
    ...recording.diagnostics,
    device: describeDevice(),
  };

  if (!recording.speechDetected || recording.audio === null) {
    return submitSkippedAnswer(signal, recordingInfo);
  }

  return submitAudioAnswer(recording.audio, signal, recordingInfo);
}
