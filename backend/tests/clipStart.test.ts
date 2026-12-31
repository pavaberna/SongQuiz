import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLIP_DURATION_SECONDS,
  MAX_PLAYABLE_DURATION_SECONDS,
  MIN_PLAYABLE_DURATION_SECONDS,
} from "../src/config/songRules";
import { calculateStartOffset } from "../src/utils/gameRound";

function getRange(duration: number): [number, number] {
  const random = vi.spyOn(Math, "random");
  const earliest = random.mockReturnValue(0) && calculateStartOffset(duration);
  const latest =
    random.mockReturnValue(0.999999) && calculateStartOffset(duration);

  return [earliest, latest];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("calculateStartOffset", () => {
  it("starts between 15% and 70% of the video", () => {
    expect(getRange(231)).toEqual([35, 161]);
    expect(getRange(400)).toEqual([60, 280]);
  });

  it("never starts in the first 20 seconds", () => {
    expect(getRange(120)).toEqual([20, 84]);
  });

  it("fits the whole clip into every playable video", () => {
    for (
      let duration = MIN_PLAYABLE_DURATION_SECONDS;
      duration <= MAX_PLAYABLE_DURATION_SECONDS;
      duration++
    ) {
      const [earliest, latest] = getRange(duration);

      expect(earliest).toBeGreaterThanOrEqual(20);
      expect(latest).toBeGreaterThan(earliest);
      expect(latest + CLIP_DURATION_SECONDS).toBeLessThan(duration);
    }
  });
});
