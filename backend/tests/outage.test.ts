import { APIError } from "openai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listenToAnswer } from "../src/services/answerJudgeService";
import { transcribeAnswer } from "../src/services/answerTranscriptionService";
import { generateTextWithFallback } from "../src/services/geminiClient";
import {
  getAudioFileName,
  toSpeechToTextError,
  transcribeAudio,
} from "../src/services/speechToTextService";
import { AppError } from "../src/utils/appError";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
vi.mock("../src/services/speechToTextService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  transcribeAudio: vi.fn(),
}));
vi.mock("../src/services/answerJudgeService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listenToAnswer: vi.fn(),
}));

const file = {
  buffer: Buffer.from("audio"),
  mimetype: "audio/mp4",
  originalname: "answer.webm",
};
const audio = { buffer: file.buffer, mimeType: "audio/mp4" };
const speechToText = vi.mocked(transcribeAudio);
const listen = vi.mocked(listenToAnswer);

beforeEach(() => {
  generateContent.mockReset();
  speechToText.mockReset();
  listen.mockReset();
});

describe("a Gemini request", () => {
  const request = { contents: "test", fallbackModel: "backup", retryDelayMs: 1 };

  it("gives up on a model that never answers and tries again", async () => {
    generateContent
      .mockImplementationOnce(
        ({ config }: { config: { abortSignal: AbortSignal } }) =>
          new Promise((_, reject) => {
            config.abortSignal.addEventListener("abort", () =>
              reject(new Error("aborted")),
            );
          }),
      )
      .mockResolvedValueOnce({ text: "ok" });

    expect(
      await generateTextWithFallback({ ...request, attemptTimeoutMs: 1000 }),
    ).toMatchObject({ text: "ok" });
  });

  it("does not repeat a request that can never succeed", async () => {
    generateContent.mockRejectedValue(
      Object.assign(new Error("API key not valid"), { status: 403 }),
    );

    await expect(generateTextWithFallback(request)).rejects.toMatchObject({
      code: "gemini_auth",
    });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });
});

describe("speech to text errors", () => {
  const apiError = (status: number, message: string) =>
    new APIError(status, { message }, message, new Headers());

  it("recognises a damaged recording", () => {
    expect(
      toSpeechToTextError(
        apiError(400, "Audio file might be corrupted or unsupported"),
      ).code,
    ).toBe("audio_unreadable");
  });

  it.each([
    apiError(500, "corrupted internal state"),
    apiError(429, "Rate limit reached"),
    new Error("Connection error."),
  ])("treats %s as an outage", (error) => {
    expect(toSpeechToTextError(error).code).toBe("speech_to_text_error");
  });

  it("names the file after its real format", () => {
    expect(getAudioFileName(file)).toBe("recording.mp4");
    expect(
      getAudioFileName({ ...file, mimetype: "audio/webm;codecs=opus" }),
    ).toBe("recording.webm");
  });
});

describe("transcribeAnswer", () => {
  it("lets Gemini write down the answer when speech to text is down", async () => {
    speechToText.mockRejectedValue(new AppError("speech_to_text_error", "down"));
    listen.mockResolvedValue({ heardText: "ABBA", model: "gemini" });

    expect(await transcribeAnswer(file, audio, "hu")).toEqual({
      text: "ABBA",
      model: "gemini",
    });
    expect(listen).toHaveBeenCalledWith(audio);
  });

  it("does not guess from a damaged recording", async () => {
    speechToText.mockRejectedValue(new AppError("audio_unreadable", "damaged"));

    await expect(transcribeAnswer(file, audio, "hu")).rejects.toMatchObject({
      code: "audio_unreadable",
    });
    expect(listen).not.toHaveBeenCalled();
  });

  it("reports the outage when both services are down", async () => {
    speechToText.mockRejectedValue(new AppError("speech_to_text_error", "down"));
    listen.mockRejectedValue(new Error("down"));

    await expect(transcribeAnswer(file, audio, "hu")).rejects.toMatchObject({
      code: "speech_to_text_error",
    });
  });
});
