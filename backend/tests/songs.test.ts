import { describe, expect, it } from "vitest";
import {
  getEffectiveHungarianSongMode,
  matchesSongOrigin,
  type GenreInterpretation,
} from "../src/services/genreInterpretationService";
import {
  getRequestedGenres,
  matchesEveryRequestedGenre,
} from "../src/services/songGenreService";
import {
  getUniqueSongs,
  partitionSongsByHistory,
  songsHaveSameIdentity,
} from "../src/services/songHistoryStore";
import { isYearInMusicPeriod } from "../src/utils/musicPeriod";

const song = (artist: string, title: string, youtubeId: string | null = null) => ({
  artist,
  title,
  youtubeId,
});

describe("song identity", () => {
  it.each([
    [song("The White Stripes", "Seven Nation Army"), song("White Stripes", "Seven Nation Army")],
    [song("Tankcsapda", "Mennyország Tourist"), song("tankcsapda", "Mennyorszag tourist")],
    [song("Kraftwerk", "Tour de France (2009 Remaster)"), song("Kraftwerk", "Tour de France")],
    [song("Lady Gaga ft. Colby O'Donis", "Just Dance"), song("Lady Gaga", "Just Dance")],
    [song("A", "B", "same-video"), song("C", "D", "same-video")],
  ])("%j is the same song as %j", (first, second) => {
    expect(songsHaveSameIdentity(first, second)).toBe(true);
  });

  it.each([
    [song("Eruption", "One Way Ticket"), song("Neil Sedaka", "One Way Ticket")],
    [song("Queen", "Innuendo"), song("Queen", "Bohemian Rhapsody")],
  ])("%j is not the same song as %j", (first, second) => {
    expect(songsHaveSameIdentity(first, second)).toBe(false);
  });

  it("drops repeated songs", () => {
    expect(
      getUniqueSongs([
        song("The Strokes", "Reptilia"),
        song("Strokes", "Reptilia (Official Video)"),
        song("Muse", "Uprising"),
      ]),
    ).toHaveLength(2);
  });

  it("separates recently played songs", () => {
    const { freshSongs, recentSongs } = partitionSongsByHistory(
      [song("Muse", "Uprising"), song("The Strokes", "Reptilia")],
      [song("Strokes", "Reptilia")],
    );

    expect(freshSongs.map(({ artist }) => artist)).toEqual(["Muse"]);
    expect(recentSongs.map(({ artist }) => artist)).toEqual(["The Strokes"]);
  });
});

describe("genres", () => {
  it.each([
    ["Rock, Pop", ["rock", "pop"]],
    ["rock és pop.", ["rock", "pop"]],
    ["mindegy", []],
    ["rock, pop, jazz, metal", ["rock", "pop", "jazz"]],
  ])("reads %j as %j", (input, genres) => {
    expect(getRequestedGenres(input)).toEqual(genres);
  });

  it("treats rap as hip-hop", () => {
    expect(matchesEveryRequestedGenre(["hip-hop"], ["rap"])).toBe(true);
  });

  it("needs every requested genre", () => {
    expect(matchesEveryRequestedGenre(["rock"], ["rock", "pop"])).toBe(false);
    expect(matchesEveryRequestedGenre(["rock", "pop"], ["rock", "pop"])).toBe(true);
  });
});

describe("song origin", () => {
  it("lets a Hungarian genre override the setting", () => {
    expect(
      getEffectiveHungarianSongMode("foreign_only", {
        requiredOrigin: "hungarian",
      } as GenreInterpretation),
    ).toBe("hungarian_only");
    expect(getEffectiveHungarianSongMode("mixed", null)).toBe("mixed");
  });

  it("filters by the main artist's country", () => {
    expect(matchesSongOrigin("HU", "hungarian_only")).toBe(true);
    expect(matchesSongOrigin("US", "hungarian_only")).toBe(false);
    expect(matchesSongOrigin("HU", "foreign_only")).toBe(false);
    expect(matchesSongOrigin(null, "foreign_only")).toBe(true);
  });
});

describe("music period", () => {
  it.each([
    [1990, "1990s", true],
    [1999, "1990s", true],
    [2000, "1990s", false],
    [1995, "1995", true],
    [1996, "1995", false],
    [1960, "mixed", true],
  ])("year %i in %s is %s", (year, period, expected) => {
    expect(isYearInMusicPeriod(year, period)).toBe(expected);
  });
});
