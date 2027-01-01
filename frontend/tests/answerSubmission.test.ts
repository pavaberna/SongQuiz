import { beforeEach, describe, expect, it, vi } from "vitest";
import { submitAudioAnswer } from "../src/api/answerApi";
import { ApiError } from "../src/api/apiError";
import { transcribeAudio } from "../src/api/speechApi";
import { recordAudio } from "../src/audio/recordAudio";
import {
  recordAndSubmitAnswer,
  UnreadableRecordingError,
} from "../src/features/gameplay/recordAndSubmitAnswer";
import { AnswerNotScoredError } from "../src/features/gameplay/submitPendingAnswer";
import type {
  PendingAnswer,
  SubmitAudioAnswerResponse,
} from "../src/types/answer";

vi.mock("../src/api/answerApi");
vi.mock("../src/api/speechApi");
vi.mock("../src/audio/recordAudio");
vi.mock("../src/config/answerSubmission", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ANSWER_SUBMIT_RETRY_DELAY_MS: 1,
}));

const submit = vi.mocked(submitAudioAnswer);
const record = vi.mocked(recordAudio);
const response = { transcript: "ABBA" } as SubmitAudioAnswerResponse;
const outage = new ApiError("gemini_overloaded", "overloaded");
const damaged = new ApiError("audio_unreadable", "damaged");

function start(pendingAnswer?: PendingAnswer) {
  const controller = new AbortController();
  const saved: { answer: PendingAnswer | null } = { answer: null };
  const onAnswerRetry = vi.fn(async () => undefined);
  const result = recordAndSubmitAnswer({
    language: "hu",
    onAnswerRecorded: (answer) => {
      saved.answer = answer;
    },
    onAnswerRetry,
    onSubmitRetry: () => undefined,
    pendingAnswer,
    signal: controller.signal,
  });

  return { controller, onAnswerRetry, result, saved };
}

const usedJudging = () => submit.mock.calls.map((call) => call[3]);

beforeEach(() => {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  submit.mockReset();
  record.mockReset().mockResolvedValue({
    audio: new Blob(["voice"]),
    diagnostics: { inputSilent: false },
    speechDetected: true,
  } as Awaited<ReturnType<typeof recordAudio>>);
});

describe("recordAndSubmitAnswer", () => {
  it.each([
    ["Queen", true],
    ["", false],
  ])(
    "checks an unclear sound with the transcriber (%j)",
    async (transcript, hasAudio) => {
      record.mockResolvedValue({
        audio: new Blob(["voice"]),
        diagnostics: { inputSilent: false, unclearSound: true },
        speechDetected: false,
      } as Awaited<ReturnType<typeof recordAudio>>);
      vi.mocked(transcribeAudio).mockResolvedValue(transcript);
      submit.mockResolvedValue(response);
      const { result, saved } = start();

      await result;
      expect(saved.answer?.audio !== null).toBe(hasAudio);
    },
  );

  it("sends the same recording again after an outage", async () => {
    submit.mockRejectedValueOnce(outage).mockResolvedValueOnce(response);

    expect(await start().result).toBe(response);
    expect(record).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0]).toBe(submit.mock.calls[1][0]);
    expect(usedJudging()).toEqual([undefined, "matched"]);
  });

  it("keeps the recording and sends it after Resume without a new answer", async () => {
    submit.mockRejectedValue(outage);
    const first = start();

    await expect(first.result).rejects.toThrow(AnswerNotScoredError);
    submit.mockReset().mockResolvedValue(response);

    expect(await start(first.saved.answer!).result).toBe(response);
    expect(record).toHaveBeenCalledTimes(1);
    expect(usedJudging()).toEqual(["always"]);
  });

  it("asks for a new answer when the recording is damaged", async () => {
    submit.mockRejectedValueOnce(damaged).mockResolvedValueOnce(response);
    const { onAnswerRetry, result } = start();

    expect(await result).toBe(response);
    expect(onAnswerRetry).toHaveBeenCalledExactlyOnceWith("recording");
    expect(record).toHaveBeenCalledTimes(2);
  });

  it("stops after two damaged recordings and does not keep them", async () => {
    submit.mockRejectedValue(damaged);
    const { result, saved } = start();

    await expect(result).rejects.toThrow(UnreadableRecordingError);
    expect(saved.answer).toBeNull();
  });

  it("keeps the recording when the game is paused during the scoring", async () => {
    submit.mockImplementation(
      (_audio, signal) =>
        new Promise((_, reject) => {
          signal!.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    );
    const { controller, result, saved } = start();
    await vi.waitFor(() => expect(submit).toHaveBeenCalled());
    controller.abort();

    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(saved.answer?.audio).toBeInstanceOf(Blob);
    expect(saved.answer?.hasFailed).toBeUndefined();
  });
});
