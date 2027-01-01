import { submitReplayDecision } from "../../api/replayApi";
import { transcribeAudio } from "../../api/speechApi";
import { playVoiceLine } from "../../api/voiceApi";
import {
  isConnectionError,
  withConnectionRetry,
} from "../../api/withConnectionRetry";
import { playVoiceSafely } from "../../audio/playVoiceSafely";
import { createQuestionLimit } from "../game-setup/questionLimit";
import { openMicrophone, recordAudio } from "../../audio/recordAudio";
import {
  INITIAL_SPEECH_TIMEOUT_MS,
  SETUP_MAXIMUM_RECORDING_MS,
  SETUP_SILENCE_AFTER_SPEECH_MS,
} from "../../config/audioRecording";
import type { GameLanguage } from "../../types/language";
import type { ReplayDecisionResponse } from "../../types/replay";
import { getErrorCode } from "../../utils/errorMessages";
import { saveGameLogEntry } from "../../services/gameLogStore";

const QUESTION_ECHO_GUARD_MS = 300;

function logFailedReplayDecision(transcript: string): void {
  saveGameLogEntry({
    accepted: false,
    createdAt: new Date().toISOString(),
    decision: null,
    kind: "replay_decision",
    transcript,
  });
}

export async function listenForReplayDecision(
  language: GameLanguage,
  signal?: AbortSignal,
): Promise<ReplayDecisionResponse> {
  const questionLimit = createQuestionLimit();
  let microphonePromise = openMicrophone();
  microphonePromise.catch(() => undefined);

  function closeMicrophone(): void {
    void microphonePromise
      .then((stream) => stream.getTracks().forEach((track) => track.stop()))
      .catch(() => undefined);
  }

  try {
    while (true) {
      await playVoiceSafely(() =>
        playVoiceLine(language, "ask_play_again", signal),
      );

      const recording = await recordAudio({
        initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
        maximumDurationMs: SETUP_MAXIMUM_RECORDING_MS,
        playMicrophoneOnSound: false,
        signal,
        silenceAfterSpeechMs: SETUP_SILENCE_AFTER_SPEECH_MS,
        speechDetectionDelayMs: QUESTION_ECHO_GUARD_MS,
        stream: await microphonePromise,
      });

      const { audio, diagnostics, speechDetected } = recording;

      if ((!speechDetected && !diagnostics.unclearSound) || audio === null) {
        logFailedReplayDecision("");
        questionLimit.countSilent();

        if (diagnostics.inputSilent) {
          closeMicrophone();
          microphonePromise = openMicrophone();
          microphonePromise.catch(() => undefined);
        }

        continue;
      }

      const transcript = await withConnectionRetry(
        () =>
          transcribeAudio(audio, {
            context: "replay_decision",
            language,
            signal,
          }),
        { signal },
      );

      if (transcript.trim() === "") {
        logFailedReplayDecision(transcript);
        questionLimit.countSilent();
        continue;
      }

      try {
        return await withConnectionRetry(
          () => submitReplayDecision(transcript, signal),
          { signal },
        );
      } catch (error) {
        if (
          signal?.aborted ||
          isConnectionError(error) ||
          getErrorCode(error) === "game_replaced"
        ) {
          throw error;
        }

        questionLimit.countUnclear();
      }
    }
  } finally {
    closeMicrophone();
  }
}
