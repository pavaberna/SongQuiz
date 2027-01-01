const RECORDING_MIME_TYPES = ["audio/webm", "audio/mp4"];

export function getRecordingMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") {
    return null;
  }

  return (
    RECORDING_MIME_TYPES.find((mimeType) =>
      MediaRecorder.isTypeSupported(mimeType),
    ) ?? null
  );
}

export function getRecordingFileName(audio: Blob): string {
  return audio.type.startsWith("audio/mp4") ? "recording.mp4" : "recording.webm";
}
