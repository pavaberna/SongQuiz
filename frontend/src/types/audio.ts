export type RecordAudioOptions = {
  initialSpeechTimeoutMs: number;
  maximumDurationMs: number;
  playMicrophoneOffSound?: boolean;
  playMicrophoneOnSound?: boolean;
  signal?: AbortSignal;
  silenceAfterSpeechMs: number;
  speechDetectionDelayMs?: number;
  stream?: MediaStream;
};

export type RecordingDiagnostics = {
  microphoneOpenMs: number;
  microphoneOpenedEarly: boolean;
  recordingMs: number;
  firstSpeechMs: number | null;
  maxLevel: number;
  audioBytes: number;
  microphoneLabel: string;
  earlySound: boolean;
  inputSilent: boolean;
  noiseLevel: number;
  unclearSound: boolean;
};

export type AudioRecordingResult = {
  audio: Blob | null;
  speechDetected: boolean;
  diagnostics: RecordingDiagnostics;
};

export type AnswerRecordingInfo = RecordingDiagnostics & {
  device: string;
  attempt: number;
};
