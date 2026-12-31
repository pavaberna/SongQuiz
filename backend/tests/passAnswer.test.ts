import { describe, expect, it } from "vitest";
import {
  detectPassAnswer,
  mentionsArtistOrTitle,
} from "../src/services/passAnswerService";

describe("detectPassAnswer", () => {
  it.each([
    "Nem tudom.",
    "Passz!",
    "pass",
    "Skip",
    "Bass.",
    "Paws",
    "Fogalmam sincs.",
    "Ötletem sincs",
    "I don't know.",
    "I don’t know",
    "Passz,nem tudom",
    "Hát, nem tudom, ki ez.",
  ])("treats %j as a full pass", (answer) => {
    expect(detectPassAnswer(answer)).toBe("full");
  });

  it.each([
    "Nem tudom. Depeche Mode.",
    "Dopeman, nem tudom a szám címét.",
    "Skip Marley",
    "Pass the Dutchie",
  ])("sends %j to the judge", (answer) => {
    expect(detectPassAnswer(answer)).toBe("partial");
  });

  it.each(["Passenger, Let Her Go", "Passionfruit", "Depeche Mode", ""])(
    "does not see a pass in %j",
    (answer) => {
      expect(detectPassAnswer(answer)).toBe("none");
    },
  );
});

describe("mentionsArtistOrTitle", () => {
  it("recognises a song whose title is a pass phrase", () => {
    expect(
      mentionsArtistOrTitle("Nem tudom.", { artist: "X", title: "Nem tudom" }),
    ).toBe(true);
  });

  it("does not match an unrelated song", () => {
    expect(
      mentionsArtistOrTitle("Passz", {
        artist: "Britney Spears",
        title: "Toxic",
      }),
    ).toBe(false);
  });
});
