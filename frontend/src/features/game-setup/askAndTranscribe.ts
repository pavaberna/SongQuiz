import { transcribeAudio } from "../../api/speechApi";
import { withConnectionRetry } from "../../api/withConnectionRetry";
import { playVoiceInstruction, playVoiceLine } from "../../api/voiceApi";
import { recordAudio } from "../../audio/recordAudio";
import {
  INITIAL_SPEECH_TIMEOUT_MS,
  SETUP_MAXIMUM_RECORDING_MS,
  SETUP_SILENCE_AFTER_SPEECH_MS,
} from "../../config/audioRecording";
import type { AskAndTranscribeOptions } from "../../types/gameSetup";

export async function askAndTranscribe({
  language,
  onStatusChange,
  signal,
  transcriptionContext,
  voiceLineKey,
}: AskAndTranscribeOptions): Promise<string | null> {
  onStatusChange("speaking");

  if (typeof voiceLineKey === "string") {
    await playVoiceLine(language, voiceLineKey, signal);
  } else {
    await playVoiceInstruction(language, voiceLineKey, signal);
  }

  onStatusChange("recording");
  const recording = await recordAudio({
    initialSpeechTimeoutMs: INITIAL_SPEECH_TIMEOUT_MS,
    maximumDurationMs: SETUP_MAXIMUM_RECORDING_MS,
    signal,
    silenceAfterSpeechMs: SETUP_SILENCE_AFTER_SPEECH_MS,
  });

  const { audio, speechDetected } = recording;

  if (!speechDetected || audio === null) {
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

  return transcript;
}
