import { transcribeAudio } from "../../api/speechApi";
import { withConnectionRetry } from "../../api/withConnectionRetry";
import { playVoiceInstruction, playVoiceLine } from "../../api/voiceApi";
import { playVoiceSafely } from "../../audio/playVoiceSafely";
import { recordAudio } from "../../audio/recordAudio";
import {
  INITIAL_SPEECH_TIMEOUT_MS,
  SETUP_MAXIMUM_RECORDING_MS,
  SETUP_SILENCE_AFTER_SPEECH_MS,
} from "../../config/audioRecording";
import type { AskAndTranscribeOptions } from "../../types/gameSetup";

export async function askAndTranscribe({
  language,
  onQuestionUnheard,
  onStatusChange,
  signal,
  transcriptionContext,
  voiceLineKey,
}: AskAndTranscribeOptions): Promise<string | null> {
  onStatusChange("speaking");

  onQuestionUnheard(null);

  const wasHeard = await playVoiceSafely(() =>
    typeof voiceLineKey === "string"
      ? playVoiceLine(language, voiceLineKey, signal)
      : playVoiceInstruction(language, voiceLineKey, signal),
  );

  if (!wasHeard) {
    onQuestionUnheard(voiceLineKey);
  }

  onStatusChange("recording");
  const recording = await recordAudio({
    initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
    maximumDurationMs: SETUP_MAXIMUM_RECORDING_MS,
    signal,
    silenceAfterSpeechMs: SETUP_SILENCE_AFTER_SPEECH_MS,
  });

  const { audio, diagnostics, speechDetected } = recording;

  if ((!speechDetected && !diagnostics.unclearSound) || audio === null) {
    return null;
  }

  onStatusChange("transcribing");

  const transcript = await withConnectionRetry(
    () =>
      transcribeAudio(audio, {
        context: transcriptionContext,
        language,
        signal,
      }),
    { signal },
  );

  return !speechDetected && transcript.trim() === "" ? null : transcript;
}
