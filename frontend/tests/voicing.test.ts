import { describe, expect, it } from "vitest";
import { containsVoice } from "../src/audio/voicing";

const SAMPLE_RATE = 48000;
const CHECK_SAMPLES = 2400;
const SAMPLE_COUNT = 16384;

function createSpeech(pitch: number, level: number): Float32Array {
  return Float32Array.from({ length: SAMPLE_COUNT }, (_, index) =>
    [1, 2, 3, 4, 5].reduce(
      (total, harmonic) =>
        total +
        (level / harmonic) *
          Math.sin((2 * Math.PI * pitch * harmonic * index) / SAMPLE_RATE),
      0,
    ),
  );
}

function createWaterNoise(level: number): Float32Array {
  let seed = 1;
  let previous = 0;

  return Float32Array.from({ length: SAMPLE_COUNT }, () => {
    seed = (seed * 16807) % 2147483647;
    previous = previous * 0.7 + (seed / 2147483647 - 0.5) * 0.6;

    return previous * level;
  });
}

describe("containsVoice", () => {
  it.each([100, 180, 260])("hears a voice of %i Hz", (pitch) => {
    expect(
      containsVoice(createSpeech(pitch, 0.1), SAMPLE_RATE, CHECK_SAMPLES),
    ).toBe(true);
  });

  it("hears a voice over running water", () => {
    const water = createWaterNoise(0.1);
    const mixed = createSpeech(150, 0.1).map(
      (sample, index) => sample + water[index],
    );

    expect(containsVoice(mixed, SAMPLE_RATE, CHECK_SAMPLES)).toBe(true);
  });

  it("does not take running water for a voice", () => {
    expect(
      containsVoice(createWaterNoise(0.3), SAMPLE_RATE, CHECK_SAMPLES),
    ).toBe(false);
  });

  it("does not take silence for a voice", () => {
    expect(
      containsVoice(new Float32Array(SAMPLE_COUNT), SAMPLE_RATE, CHECK_SAMPLES),
    ).toBe(false);
  });
});
