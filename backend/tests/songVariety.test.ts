import { describe, expect, it } from "vitest";
import { buildSongListPrompt } from "../src/prompts/songListPrompt";
import {
  getUniqueSongs,
  partitionSongsByHistory,
} from "../src/services/songHistoryStore";
import {
  pickGenreMix,
  pickTargetYears,
} from "../src/services/songVarietyService";

describe("pickTargetYears", () => {
  it("stays inside the requested decade and never points to the future", () => {
    for (const year of pickTargetYears("2020s", 200, 2026)) {
      expect(year).toBeGreaterThanOrEqual(2020);
      expect(year).toBeLessThanOrEqual(2026);
    }
  });

  it("covers several decades when no period was requested", () => {
    const decades = new Set(
      pickTargetYears("mixed", 300, 2026).map((year) => Math.floor(year / 10)),
    );

    expect(decades.size).toBeGreaterThanOrEqual(5);
  });

  it("has nothing to plan for a single year", () => {
    expect(pickTargetYears("1999", 10)).toEqual([]);
  });
});

describe("pickGenreMix", () => {
  it("returns different genres", () => {
    const genres = pickGenreMix();

    expect(new Set(genres).size).toBe(genres.length);
  });
});

describe("the song list prompt", () => {
  it("contains the variety plan and the recent artists", () => {
    const prompt = buildSongListPrompt({
      players: 2,
      songsPerPlayer: 5,
      decade: "mixed",
      genre: "mindegy",
      language: "hu",
      hungarianSongMode: "mixed",
      curationFocus: "",
      excludedSongs: [{ artist: "OutKast", title: "Hey Ya!" }],
      generatedSongCount: 13,
      hungarianSongCount: 3,
      popularityTierCounts: { mainstream: 5, familiar: 5, discovery: 3 },
      requestedGenres: [],
      variationId: "test",
      genreMix: ["punk"],
      recentArtists: ["OutKast"],
      targetYears: [1987],
    });

    expect(prompt).toContain("in any order: 1987");
    expect(prompt).toContain("across them: punk");
    expect(prompt).toContain("enough of them: OutKast");
    expect(prompt).toContain("- OutKast - Hey Ya!");
  });
});

describe("the song history", () => {
  const history = [
    { artist: "OutKast", title: "Hey Ya!", youtubeId: "a" },
    { artist: "WellHello", title: "Rakpart", youtubeId: "b" },
  ];

  it("recognises played songs by video or by name, oldest first", () => {
    const result = partitionSongsByHistory(
      [
        { artist: "Wellhello", title: "Rakpart (Official Video)" },
        { artist: "Someone", title: "Other name", youtubeId: "a" },
        { artist: "ABBA", title: "Waterloo" },
      ],
      history,
    );

    expect(result.freshSongs.map(({ title }) => title)).toEqual(["Waterloo"]);
    expect(result.recentSongs.map(({ artist }) => artist)).toEqual([
      "Someone",
      "Wellhello",
    ]);
  });

  it("keeps the first copy of a song", () => {
    expect(
      getUniqueSongs([
        ...history,
        { artist: "Outkast", title: "Hey Ya", youtubeId: "c" },
      ]),
    ).toEqual(history);
  });
});
