import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/apiError";
import { submitReplayDecision } from "../src/api/replayApi";
import { transcribeAudio } from "../src/api/speechApi";
import { playVoiceLine } from "../src/api/voiceApi";
import { openMicrophone, recordAudio } from "../src/audio/recordAudio";
import {
  MAX_SILENT_QUESTIONS,
  MAX_UNCLEAR_QUESTIONS,
} from "../src/config/waiting";
import { askUntilValid } from "../src/features/game-setup/askUntilValid";
import { parsePlayerCount } from "../src/features/game-setup/parsePlayerCount";
import { listenForReplayDecision } from "../src/features/gameplay/listenForReplayDecision";
import type { AudioRecordingResult } from "../src/types/audio";
import type { ReplayDecisionResponse } from "../src/types/replay";

vi.mock("../src/api/replayApi");
vi.mock("../src/api/speechApi");
vi.mock("../src/api/voiceApi");
vi.mock("../src/audio/recordAudio");
vi.mock("../src/services/gameLogStore");

const voice = vi.mocked(playVoiceLine);
const record = vi.mocked(recordAudio);
const transcribe = vi.mocked(transcribeAudio);
const decide = vi.mocked(submitReplayDecision);
const replay = { result: { decision: "replay" } } as ReplayDecisionResponse;

function recording(speechDetected: boolean): AudioRecordingResult {
  return {
    audio: new Blob(["a"]),
    diagnostics: { inputSilent: false },
    speechDetected,
  } as AudioRecordingResult;
}

function unclearRecording(): AudioRecordingResult {
  const result = recording(false);

  return {
    ...result,
    diagnostics: { ...result.diagnostics, unclearSound: true },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  voice.mockResolvedValue(undefined);
  record.mockResolvedValue(recording(true));
  vi.mocked(openMicrophone).mockResolvedValue({
    getTracks: () => [],
  } as unknown as MediaStream);
});

function askPlayers(onQuestionUnheard = vi.fn()) {
  return askUntilValid({
    language: "hu",
    onQuestionUnheard,
    onStatusChange: () => undefined,
    parseAnswer: parsePlayerCount,
    transcriptionContext: "player_count",
    voiceLineKey: "welcome_player_count",
  });
}

describe("askUntilValid", () => {
  it("transcribes an unclear sound instead of treating it as silence", async () => {
    record.mockResolvedValue(unclearRecording());
    transcribe.mockResolvedValueOnce("").mockResolvedValueOnce("ketten");

    expect((await askPlayers()).value).toBe(2);
    expect(voice.mock.calls.map((call) => call[1])).toEqual([
      "welcome_player_count",
      "welcome_player_count",
    ]);
  });

  it("shows the question and goes on when the voice fails", async () => {
    voice.mockRejectedValue(new Error("no sound"));
    transcribe.mockResolvedValueOnce("izé").mockResolvedValueOnce("ketten");
    const onQuestionUnheard = vi.fn();

    expect((await askPlayers(onQuestionUnheard)).value).toBe(2);
    expect(onQuestionUnheard.mock.calls.flat()).toEqual([
      null,
      "welcome_player_count",
      null,
      "welcome_player_count",
    ]);
  });

  it("stops asking an empty room", async () => {
    record.mockResolvedValue(recording(false));

    await expect(askPlayers()).rejects.toMatchObject({
      name: "NobodyAnsweredError",
    });
    expect(voice).toHaveBeenCalledTimes(MAX_SILENT_QUESTIONS);
  });

  it("stops after too many unclear answers", async () => {
    transcribe.mockResolvedValue("izé");

    await expect(askPlayers()).rejects.toMatchObject({
      name: "NobodyAnsweredError",
    });
    expect(voice).toHaveBeenCalledTimes(MAX_UNCLEAR_QUESTIONS);
  });

  it("stops when the player cancels", async () => {
    voice.mockRejectedValue(new DOMException("cancelled", "AbortError"));

    await expect(askPlayers()).rejects.toMatchObject({ name: "AbortError" });
    expect(record).not.toHaveBeenCalled();
  });
});

describe("listenForReplayDecision", () => {
  it("asks again after an unclear answer, even without voice", async () => {
    voice.mockRejectedValue(new Error("no sound"));
    transcribe.mockResolvedValue("igen");
    decide
      .mockRejectedValueOnce(new Error("Unknown replay decision."))
      .mockResolvedValueOnce(replay);

    expect(await listenForReplayDecision("hu")).toBe(replay);
  });

  it("stops asking an empty room", async () => {
    record.mockResolvedValue(recording(false));

    await expect(listenForReplayDecision("hu")).rejects.toMatchObject({
      name: "NobodyAnsweredError",
    });
    expect(voice).toHaveBeenCalledTimes(MAX_SILENT_QUESTIONS);
  });

  it("reports a speech recognition failure instead of asking forever", async () => {
    transcribe.mockRejectedValue(new ApiError("speech_to_text_error", "down"));

    await expect(listenForReplayDecision("hu")).rejects.toMatchObject({
      code: "speech_to_text_error",
    });
  });
});
