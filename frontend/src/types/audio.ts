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

/** Facts about one recording, sent to the game log for debugging. */
export type RecordingDiagnostics = {
  /** Time getUserMedia took; 0 when the microphone was opened in advance. */
  microphoneOpenMs: number;
  microphoneOpenedEarly: boolean;
  /** From the recorder start to its stop. */
  recordingMs: number;
  /** First sound above the speech threshold, from the recorder start. */
  firstSpeechMs: number | null;
  /** Loudest level seen (speech threshold: 0.02). */
  maxLevel: number;
  audioBytes: number;
  /** The browser's name for the microphone, e.g. a Bluetooth headset. */
  microphoneLabel: string;
};

export type AudioRecordingResult = {
  audio: Blob | null;
  speechDetected: boolean;
  diagnostics: RecordingDiagnostics;
};

/** What the answer upload sends to the game log. */
export type AnswerRecordingInfo = RecordingDiagnostics & {
  device: string;
};
