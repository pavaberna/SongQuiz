import { beforeEach, describe, expect, it, vi } from "vitest";
import { isQuotedFromAnswer } from "../src/services/answerEvidenceService";
import {
  calculateAnswerPoints,
  judgeSongAnswer,
  judgeSongAnswerFromAudio,
  judgeTitleOnlyLocally,
  mergeJudgeResults,
} from "../src/services/answerJudgeService";
import { generateTextWithFallback } from "../src/services/geminiClient";
import type { JudgeSongAnswerResult } from "../src/types/answer";

vi.mock("../src/services/geminiClient", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  generateTextWithFallback: vi.fn(),
}));

const gemini = vi.mocked(generateTextWithFallback);

function geminiReplies(reply: object): void {
  gemini.mockResolvedValueOnce({
    text: JSON.stringify(reply),
    model: "test-model",
  } as Awaited<ReturnType<typeof generateTextWithFallback>>);
}

function verdict(overrides: object = {}): object {
  return {
    artistQuote: "",
    titleQuote: "",
    artistCorrect: false,
    titleCorrect: false,
    fullArtistMatch: false,
    fullTitleMatch: false,
    reason: "test",
    ...overrides,
  };
}

function result(
  artistCorrect: boolean,
  titleCorrect: boolean,
  perfectMatch = false,
): JudgeSongAnswerResult {
  return { artistCorrect, titleCorrect, perfectMatch, reason: "" };
}

beforeEach(() => {
  gemini.mockReset();
});

describe("calculateAnswerPoints", () => {
  it.each([
    [result(false, false), 0],
    [result(true, false), 10],
    [result(false, true), 10],
    [result(true, true), 20],
    [result(true, true, true), 25],
  ])("%j is worth %i points", (judgeResult, points) => {
    expect(calculateAnswerPoints(judgeResult)).toBe(points);
  });
});

describe("judgeSongAnswer", () => {
  it.each([
    "Queen, Bohemian Rhapsody",
    "bohemian rhapsody queen",
    "Szerintem ez a Queen: Bohemian Rhapsody!",
  ])("gives full points to %j without asking Gemini", async (playerAnswer) => {
    const judged = await judgeSongAnswer({
      playerAnswer,
      correctArtist: "Queen",
      correctTitle: "Bohemian Rhapsody",
    });

    expect(calculateAnswerPoints(judged)).toBe(25);
    expect(gemini).not.toHaveBeenCalled();
  });

  it("accepts a misheard title that Gemini quotes from the answer", async () => {
    geminiReplies(
      verdict({ titleQuote: "Kibédi", titleCorrect: true, fullTitleMatch: true }),
    );

    const judged = await judgeSongAnswer({
      playerAnswer: "Kibédi.",
      correctArtist: "Little Big",
      correctTitle: "Skibidi",
    });

    expect(calculateAnswerPoints(judged)).toBe(10);
  });

  it("gives no points when Gemini quotes words nobody said", async () => {
    geminiReplies(
      verdict({
        artistQuote: "Republic",
        titleQuote: "Szállj el kismadár",
        artistCorrect: true,
        titleCorrect: true,
        fullArtistMatch: true,
        fullTitleMatch: true,
      }),
    );

    const judged = await judgeSongAnswer({
      playerAnswer: "Ismered-e valaki?",
      correctArtist: "Republic",
      correctTitle: "Szállj el kismadár",
    });

    expect(calculateAnswerPoints(judged)).toBe(0);
    expect(judged.reason).toContain("Rejected quote");
  });

  it("keeps the artist's points when only the title quote is invented", async () => {
    geminiReplies(
      verdict({
        artistQuote: "Depeche Mode",
        titleQuote: "Enjoy the Silence",
        artistCorrect: true,
        titleCorrect: true,
        fullArtistMatch: true,
        fullTitleMatch: true,
      }),
    );

    const judged = await judgeSongAnswer({
      playerAnswer: "Nem tudom. Depeche Mode.",
      correctArtist: "Depeche Mode",
      correctTitle: "Enjoy the Silence",
    });

    expect(calculateAnswerPoints(judged)).toBe(10);
  });

  it.each([
    ["nemi duali passzam", "Dua Lipa", "New Rules", "duali", "nemi", 10],
    ["One Way Ticket Bonnie M-től.", "Eruption", "One Way Ticket", "Bonnie M-től", "One Way Ticket", 10],
    ["House, Why Not?", "Groovehouse", "Hajnal", "House", "Why Not", 0],
    ["a menam lozjor szav", "Eminem", "Lose Yourself", "a menam", "lozjor szav", 25],
  ])(
    "gives points in %j only for what sounds like %s - %s",
    async (playerAnswer, correctArtist, correctTitle, artistQuote, titleQuote, points) => {
      geminiReplies(
        verdict({
          artistQuote,
          titleQuote,
          artistCorrect: true,
          titleCorrect: true,
          fullArtistMatch: true,
          fullTitleMatch: true,
        }),
      );

      const judged = await judgeSongAnswer({
        playerAnswer,
        correctArtist,
        correctTitle,
      });

      expect(calculateAnswerPoints(judged)).toBe(points);
    },
  );

  it.each([
    ["In the Echo.", "LOST IN THE ECHO", false],
    ["Ez velem.", "Vetkezz velem", false],
    ["Smells like teen", "Smells Like Teen Spirit", false],
    ["Slap This", "Slap This RMX", true],
    ["Bulibuli!", "Kanbuli", false],
    ["Kibédi", "Skibidi", true],
    ["szerintem ez a Forradalza", "Faradenza", true],
    ["Everybody", "Everybody (Little Big Are Back)", true],
    ["lávv téksz óver", "Love Takes Over", true],
  ])(
    "in artist mode %j for %s is accepted: %s",
    async (playerAnswer, correctTitle, isAccepted) => {
      geminiReplies(
        verdict({
          titleQuote: playerAnswer,
          titleCorrect: true,
          fullTitleMatch: true,
        }),
      );

      const judged = await judgeSongAnswer({
        playerAnswer,
        correctArtist: "Valaki",
        correctTitle,
        titleOnly: true,
      });

      expect(judged.titleCorrect).toBe(isAccepted);
    },
  );

  it("rejects an incomplete Gemini reply", async () => {
    geminiReplies({ artistCorrect: true });

    await expect(
      judgeSongAnswer({
        playerAnswer: "valami",
        correctArtist: "Queen",
        correctTitle: "Innuendo",
      }),
    ).rejects.toThrow("Invalid answer judge response");
  });
});

describe("judgeSongAnswerFromAudio", () => {
  const params = {
    audio: Buffer.from("audio"),
    audioMimeType: "audio/webm",
    transcript: "fagylalt",
    correctArtist: "Republic",
    correctTitle: "Szállj el kismadár",
  };

  it("never sends the correct answer to the listening model", async () => {
    geminiReplies({ heardText: "" });

    await judgeSongAnswerFromAudio(params);

    const request = JSON.stringify(gemini.mock.calls[0][0]);
    expect(request).not.toContain(params.correctArtist);
    expect(request).not.toContain("kismadár");
    expect(request).not.toContain(params.transcript);
  });

  it("judges what it heard", async () => {
    geminiReplies({ heardText: "Republic, Szállj el kismadár" });

    const judged = await judgeSongAnswerFromAudio(params);

    expect(calculateAnswerPoints(judged)).toBe(25);
  });

  it("does not judge the same words twice", async () => {
    geminiReplies({ heardText: "Fagylalt!" });

    const judged = await judgeSongAnswerFromAudio(params);

    expect(calculateAnswerPoints(judged)).toBe(0);
    expect(gemini).toHaveBeenCalledTimes(1);
  });
});

describe("mergeJudgeResults", () => {
  it("never lowers the points of the transcript verdict", () => {
    const merged = mergeJudgeResults(
      result(true, true, true),
      result(false, false),
    );

    expect(calculateAnswerPoints(merged)).toBe(25);
  });

  it("adds what only the audio judge found", () => {
    const merged = mergeJudgeResults(result(true, false), result(false, true));

    expect(calculateAnswerPoints(merged)).toBe(20);
    expect(merged.source).toBe("gemini_audio");
  });
});

describe("judgeTitleOnlyLocally", () => {
  it("accepts the whole title", () => {
    expect(judgeTitleOnlyLocally("a Toxic szerintem", "Toxic")).toMatchObject({
      titleCorrect: true,
    });
  });

  it("leaves a partial title to Gemini", () => {
    expect(judgeTitleOnlyLocally("Enjoy", "Enjoy the Silence")).toBeNull();
  });
});

describe("isQuotedFromAnswer", () => {
  it.each([
    ["Kibédi", "Kibédi", "Skibidi", true],
    ["lozjorszav", "a menam lozjor szav", "Lose Yourself", true],
    ["", "Nem tudom. Depeche Mode.", "Depeche Mode", true],
    ["Bass", "All About That Bass", "All About That Bass", true],
    ["Skibidi", "Kibédi", "Skibidi", false],
    ["", "Ismered-e valaki?", "Republic", false],
    ["Nem tudom", "Nem tudom, talán", "Republic", false],
  ])("quote %j from %j for %j is %s", (quote, answer, correct, expected) => {
    expect(isQuotedFromAnswer(quote, answer, correct)).toBe(expected);
  });
});
