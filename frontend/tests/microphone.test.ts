import { describe, expect, it } from "vitest";
import { getLoudestBlockLevel } from "../src/audio/audioLevel";
import {
  getMicrophoneProblem,
  MicrophoneUnsupportedError,
} from "../src/audio/microphoneProblem";
import { MicrophoneTimeoutError } from "../src/audio/microphoneTimeoutError";
import { createSpeechDetector } from "../src/audio/speechDetector";

function listen(levels: number[]) {
  const detector = createSpeechDetector();
  const loudChecks = levels.map((level) => detector.isSpeech(level));

  return { detector, loudChecks };
}

const steady = (level: number, checks: number) =>
  Array.from({ length: checks }, (_, index) =>
    index % 2 === 0 ? level : level * 1.2,
  );

describe("createSpeechDetector", () => {
  it("hears quiet speech in a quiet room", () => {
    const { detector, loudChecks } = listen([
      ...steady(0.002, 20),
      ...steady(0.013, 10),
    ]);

    expect(loudChecks.slice(0, 20)).not.toContain(true);
    expect(detector.hasSpeech()).toBe(true);
  });

  it("does not take steady road noise for speech", () => {
    const { detector } = listen(steady(0.03, 60));

    expect(detector.hasSpeech()).toBe(false);
    expect(detector.hasUnclearSound()).toBe(true);
  });

  it("measures the noise only after the microphone has started", () => {
    const { detector } = listen([
      ...steady(0, 30),
      ...steady(0.018, 60),
    ]);

    expect(detector.hasSpeech()).toBe(false);
  });

  it("hears speech over road noise and notices its end", () => {
    const { detector, loudChecks } = listen([
      ...steady(0.025, 30),
      ...steady(0.09, 20),
      ...steady(0.025, 40),
    ]);

    expect(detector.hasSpeech()).toBe(true);
    expect(loudChecks.slice(50)).not.toContain(true);
  });

  it("keeps an answer that starts at once", () => {
    const syllables = Array.from({ length: 30 }, (_, index) =>
      index % 4 === 0 ? 0.01 : 0.08,
    );

    expect(listen(syllables).detector.hasSpeech()).toBe(true);
  });

  it("treats real silence as silence", () => {
    const { detector } = listen(steady(0.003, 100));

    expect(detector.hasSpeech()).toBe(false);
    expect(detector.hasUnclearSound()).toBe(false);
  });
});

describe("getLoudestBlockLevel", () => {
  it("finds a loud block only among the checked samples", () => {
    const samples = new Float32Array(8192);
    samples.fill(0.5, 0, 2048);

    expect(getLoudestBlockLevel(samples, 8192)).toBeCloseTo(0.5);
    expect(getLoudestBlockLevel(samples, 2048)).toBe(0);
  });
});

describe("getMicrophoneProblem", () => {
  it.each([
    [new DOMException("no", "NotAllowedError"), "denied"],
    [new DOMException("no", "NotFoundError"), "missing"],
    [new DOMException("no", "NotReadableError"), "busy"],
    [new MicrophoneTimeoutError(1000), "timeout"],
    [new MicrophoneUnsupportedError("no"), "unsupported"],
    [new Error("other"), null],
  ])("%s is %s", (error, problem) => {
    expect(getMicrophoneProblem(error)).toBe(problem);
  });
});
