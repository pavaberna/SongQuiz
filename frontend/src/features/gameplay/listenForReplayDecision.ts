import { submitReplayDecision } from "../../api/replayApi";
import { transcribeAudio } from "../../api/speechApi";
import { playVoiceLine } from "../../api/voiceApi";
import { openMicrophone, recordAudio } from "../../audio/recordAudio";
import {
  INITIAL_SPEECH_TIMEOUT_MS,
  SETUP_MAXIMUM_RECORDING_MS,
  SETUP_SILENCE_AFTER_SPEECH_MS,
} from "../../config/audioRecording";
import type { GameLanguage } from "../../types/language";
import type { ReplayDecisionResponse } from "../../types/replay";
import { saveGameLogEntry } from "../../services/gameLogStore";

/** Ignores the speaker's echo right after the question ends. */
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

/**
 * Asks "Would you like a new game?" and listens for the answer.
 *
 * A yes/no answer usually comes right after the question, so the microphone
 * is opened while the question is still playing and the recording starts the
 * moment it ends. The long "microphone on" sound is skipped here, otherwise a
 * quick "igen" would be lost before the recording began.
 */
export async function listenForReplayDecision(
  language: GameLanguage,
  signal?: AbortSignal,
): Promise<ReplayDecisionResponse> {
  const microphonePromise = openMicrophone();
  // Avoid an unhandled rejection while the question is still playing.
  microphonePromise.catch(() => undefined);

  try {
    while (true) {
      await playVoiceLine(language, "ask_play_again", signal);

      const recording = await recordAudio({
        initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
        maximumDurationMs: SETUP_MAXIMUM_RECORDING_MS,
        playMicrophoneOnSound: false,
        signal,
        silenceAfterSpeechMs: SETUP_SILENCE_AFTER_SPEECH_MS,
        speechDetectionDelayMs: QUESTION_ECHO_GUARD_MS,
        stream: await microphonePromise,
      });

      if (!recording.speechDetected || recording.audio === null) {
        logFailedReplayDecision("");
        continue;
      }

      const transcript = await transcribeAudio(recording.audio, {
        context: "replay_decision",
        language,
        signal,
      });

      if (transcript.trim() === "") {
        logFailedReplayDecision(transcript);
        continue;
      }

      try {
        return await submitReplayDecision(transcript, signal);
      } catch (error) {
        if (signal?.aborted) {
          throw error;
        }
        // The backend already logged this transcript; API errors are logged too.
      }
    }
  } finally {
    void microphonePromise
      .then((stream) => stream.getTracks().forEach((track) => track.stop()))
      .catch(() => undefined);
  }
}
