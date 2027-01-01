import { describe, expect, it } from "vitest";
import { getTranscriptionPrompt } from "../src/prompts/transcriptionPrompt";
import { parseReplayDecision } from "../src/services/parseReplayDecision";
import { isPromptEcho } from "../src/services/speechToTextService";
import { AppError, classifyGeminiError } from "../src/utils/appError";
import { parseRecordingInfo } from "../src/utils/recordingInfo";

describe("parseReplayDecision", () => {
  it.each([
    ["Igeeen!", "replay"],
    ["Még egyet!", "replay"],
    ["Sure", "replay"],
    ["Nééém...", "end"],
    ["Nem szeretnénk.", "end"],
    ["Igen... nem", null],
    ["talán", null],
  ])("reads %j as %s", (answer, decision) => {
    expect(parseReplayDecision(answer)).toBe(decision);
  });
});

describe("isPromptEcho", () => {
  const prompt = getTranscriptionPrompt("hu", "song_answer");

  it("recognises the model repeating its own prompt", () => {
    expect(isPromptEcho(prompt, prompt)).toBe(true);
    expect(
      isPromptEcho("gyakran külföldi előadó vagy angol dalcím hangzik el", prompt),
    ).toBe(true);
  });

  it.each([
    "Republic, Szállj el kismadár",
    "Szerintem valami Dua Lipa szám.",
    "Fogalmam sincs, nem tudom, passz.",
  ])("keeps the real answer %j", (answer) => {
    expect(isPromptEcho(answer, prompt)).toBe(false);
  });

  it.each(["hu", "en"] as const)("every %s prompt starts with Song Quiz", (language) => {
    for (const context of [
      "decade",
      "genre",
      "player_count",
      "song_answer",
      "artist",
      "confirmation",
      "replay_decision",
    ] as const) {
      expect(getTranscriptionPrompt(language, context)).toMatch(/^Song Quiz/);
    }
  });
});

describe("classifyGeminiError", () => {
  it.each([
    [Object.assign(new Error("busy"), { status: 503 }), "gemini_overloaded"],
    [Object.assign(new Error("limit"), { status: 429 }), "gemini_quota"],
    [Object.assign(new Error("denied"), { status: 403 }), "gemini_auth"],
    [new Error("fetch failed"), "gemini_network"],
    [new Error("other"), "gemini_error"],
    [new AppError("not_enough_songs", "few"), "not_enough_songs"],
  ])("%s is %s", (error, code) => {
    expect(classifyGeminiError(error)).toBe(code);
  });
});

describe("parseRecordingInfo", () => {
  const recording = {
    microphoneOpenMs: 100,
    microphoneOpenedEarly: false,
    recordingMs: 4000,
    firstSpeechMs: null,
    maxLevel: 0,
    audioBytes: 900,
    microphoneLabel: "CarPlay",
    device: "touch iOS Chrome",
  };

  it("keeps the silent microphone facts", () => {
    expect(
      parseRecordingInfo(
        JSON.stringify({ ...recording, attempt: 2, inputSilent: true }),
      ),
    ).toEqual({ ...recording, attempt: 2, inputSilent: true });
  });

  it("keeps the noise facts", () => {
    const noisy = { ...recording, noiseLevel: 0.012, unclearSound: true };

    expect(parseRecordingInfo(noisy)).toEqual(noisy);
  });

  it("drops invalid input", () => {
    expect(parseRecordingInfo("not json")).toBeUndefined();
    expect(parseRecordingInfo({ maxLevel: "loud" })).toBeUndefined();
  });
});
