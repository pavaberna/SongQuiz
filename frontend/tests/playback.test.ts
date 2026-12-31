import { describe, expect, it } from "vitest";
import { isReplaceablePlayerError } from "../src/config/playback";

describe("isReplaceablePlayerError", () => {
  it.each([2, 5, 100, 101, 150])("replaces the song after error %i", (code) => {
    expect(isReplaceablePlayerError(code)).toBe(true);
  });

  it("does not burn songs on a page configuration error", () => {
    expect(isReplaceablePlayerError(153)).toBe(false);
  });
});
