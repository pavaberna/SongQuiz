import { describe, expect, it } from "vitest";
import { soundsLikeArtist, soundsLikeTitle } from "../src/utils/soundsLike";

describe("soundsLikeTitle", () => {
  it.each([
    ["nyú rúlz", "New Rules"],
    ["áj vil szörvájv", "I Will Survive"],
    ["Well Hello Rockport", "Rakpart"],
    ["mindegy", "MIND1"],
    ["Everybody", "Everybody (Little Big Are Back)"],
  ])("accepts %j for %s", (answer, title) => {
    expect(soundsLikeTitle(answer, title)).toBe("full");
  });

  it.each([
    ["nemi duali passzam", "New Rules"],
    ["szerintem valami szám", "Umbrella"],
    ["House, Why Not?", "Hajnal"],
    ["Ismered-e valaki?", "Szállj el kismadár"],
  ])("rejects %j for %s", (answer, title) => {
    expect(soundsLikeTitle(answer, title)).toBe("none");
  });
});

describe("soundsLikeArtist", () => {
  it.each([
    ["nemi duali passzam", "Dua Lipa"],
    ["Kriszta", "Crystal"],
    ["Punanimaszksz", "Punnany Massif"],
    ["észi díszi", "AC/DC"],
    ["Curtis", "Majka, Curtis"],
  ])("accepts %j for %s", (answer, artist) => {
    expect(soundsLikeArtist(answer, artist)).toBe("full");
  });

  it("does not take another band for the right one", () => {
    expect(soundsLikeArtist("Bonnie M-től", "Eruption")).toBe("none");
  });
});
