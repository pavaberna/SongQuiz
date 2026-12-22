export type RecordAudioOptions = {
  initialSpeechTimeoutMs: number;
  maximumDurationMs: number;
  playMicrophoneOffSound?: boolean;
  /** Set to false when the recording must start right after a question. */
  playMicrophoneOnSound?: boolean;
  signal?: AbortSignal;
  silenceAfterSpeechMs: number;
  /**
   * Sound in the first milliseconds is still recorded but does not count as
   * speech, so the echo of a just-finished question cannot end the recording.
   */
  speechDetectionDelayMs?: number;
  /** A microphone stream opened in advance; it is left open after recording. */
  stream?: MediaStream;
};

export type AudioRecordingResult = {
  audio: Blob | null;
  speechDetected: boolean;
};
