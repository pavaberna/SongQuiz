import { beforeEach, describe, expect, it, vi } from "vitest";
import { interpretArtistRequest } from "../src/services/artistInterpretationService";
import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "../src/services/geminiClient";
import { interpretGenreRequest } from "../src/services/genreInterpretationService";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

const overloaded = Object.assign(new Error("busy"), { status: 503 });
const artistReply = (found: boolean, artist: string) => ({
  text: JSON.stringify({ found, artist, originCountry: "GB" }),
});

beforeEach(() => {
  generateContent.mockReset();
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("generateTextWithFallback", () => {
  it("keeps to the total time on every attempt", async () => {
    generateContent
      .mockRejectedValueOnce(overloaded)
      .mockRejectedValueOnce(overloaded)
      .mockResolvedValueOnce({ text: "ok" });

    const response = await generateTextWithFallback({
      contents: "test",
      fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
      maxTotalMs: 15000,
      retryDelayMs: 1,
    });

    expect(response).toEqual({ model: GEMINI_LIGHT_FALLBACK_MODEL, text: "ok" });
  });
});

describe("interpretArtistRequest", () => {
  it("finds a known artist", async () => {
    generateContent.mockResolvedValueOnce(artistReply(true, "Queen"));

    expect(await interpretArtistRequest("a kvín")).toEqual({
      artist: "Queen",
      originCountry: "GB",
    });
  });

  it("says so when no such artist exists", async () => {
    generateContent.mockResolvedValue(artistReply(false, ""));

    expect(await interpretArtistRequest("nincs ilyen")).toBeNull();
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it("does not take a Gemini failure for a missing artist", async () => {
    generateContent.mockRejectedValue(new Error("broken"));

    await expect(interpretArtistRequest("Eminem")).rejects.toMatchObject({
      code: "gemini_error",
    });

    generateContent.mockReset();
    generateContent.mockResolvedValueOnce(artistReply(true, "Eminem"));

    expect(await interpretArtistRequest("Eminem")).toMatchObject({
      artist: "Eminem",
    });
  });
});

describe("interpretGenreRequest", () => {
  it("reaches Gemini", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        understoodAs: "mulatós",
        description: "party",
        mainGenres: [],
        requiredOrigin: "hungarian",
      }),
    });

    expect(await interpretGenreRequest("mulatós")).toMatchObject({
      requiredOrigin: "hungarian",
    });
  });
});
