import type { AnswerRecordingInfo } from "../types/gameLog";

const NUMBER_FIELDS = [
  "microphoneOpenMs",
  "recordingMs",
  "maxLevel",
  "audioBytes",
] as const;

export function parseRecordingInfo(raw: unknown): AnswerRecordingInfo | undefined {
  let value: unknown = raw;

  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const input = value as Record<string, unknown>;

  if (NUMBER_FIELDS.some((field) => typeof input[field] !== "number")) {
    return undefined;
  }

  return {
    microphoneOpenMs: input.microphoneOpenMs as number,
    microphoneOpenedEarly: input.microphoneOpenedEarly === true,
    recordingMs: input.recordingMs as number,
    firstSpeechMs:
      typeof input.firstSpeechMs === "number" ? input.firstSpeechMs : null,
    maxLevel: input.maxLevel as number,
    audioBytes: input.audioBytes as number,
    microphoneLabel:
      typeof input.microphoneLabel === "string"
        ? input.microphoneLabel.slice(0, 80)
        : "",
    device: typeof input.device === "string" ? input.device.slice(0, 60) : "",
    ...(typeof input.attempt === "number" ? { attempt: input.attempt } : {}),
    ...(typeof input.earlySound === "boolean"
      ? { earlySound: input.earlySound }
      : {}),
    ...(typeof input.inputSilent === "boolean"
      ? { inputSilent: input.inputSilent }
      : {}),
    ...(typeof input.noiseLevel === "number"
      ? { noiseLevel: input.noiseLevel }
      : {}),
    ...(typeof input.unclearSound === "boolean"
      ? { unclearSound: input.unclearSound }
      : {}),
  };
}
