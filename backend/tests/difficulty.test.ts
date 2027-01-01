import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSongListPrompt } from "../src/prompts/songListPrompt";
import { getArtistCatalog } from "../src/services/artistCatalogService";
import { addPlayedArtistSong } from "../src/services/artistHistoryStore";
import { generateArtistSongList } from "../src/services/artistSongListService";
import { findArtistTracks } from "../src/services/artistTrackService";
import {
  orderByDifficulty,
  parseDifficulty,
} from "../src/services/songDifficultyService";
import {
  rankTiersByViews,
  selectDiverseGameSongs,
} from "../src/services/songDiversityService";
import type { Difficulty, SongPopularityTier } from "../src/types/song";
import { asPlayer, createSong } from "./helpers/game";

vi.mock("../src/services/trackRepository");
vi.mock("../src/services/artistTrackService");
vi.mock("../src/services/artistCatalogService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getArtistCatalog: vi.fn(),
}));

const TIERS: SongPopularityTier[] = ["mainstream", "familiar", "discovery"];

function createSongs(countPerTier: number) {
  return TIERS.flatMap((popularityTier) =>
    Array.from({ length: countPerTier }, (_, index) => ({
      ...createSong("Majka", `${popularityTier} ${index + 1}`),
      popularityTier,
    })),
  );
}

const getTiers = (songs: { popularityTier: string }[]) => [
  ...new Set(songs.map(({ popularityTier }) => popularityTier)),
];

describe("parseDifficulty", () => {
  it("keeps the old behaviour for a page that does not send it", () => {
    expect(parseDifficulty(undefined)).toBe("mixed");
    expect(parseDifficulty("hard")).toBe("hard");
    expect(parseDifficulty("extreme")).toBeNull();
  });
});

describe("the songs of a game", () => {
  it.each([
    ["easy", "mainstream"],
    ["medium", "familiar"],
    ["hard", "discovery"],
  ] as const)("%s has only %s songs when there are enough", (difficulty, tier) => {
    const songs = selectDiverseGameSongs(createSongs(6), 6, difficulty);

    expect(songs).toHaveLength(6);
    expect(getTiers(songs)).toEqual([tier]);
  });

  it("fills an easy game with the next level, never with rarities first", () => {
    const tiers = getTiers(selectDiverseGameSongs(createSongs(4), 7, "easy"));

    expect(tiers.sort()).toEqual(["familiar", "mainstream"]);
  });

  it("mixes every level when nothing was chosen", () => {
    expect(getTiers(selectDiverseGameSongs(createSongs(10), 10)).sort()).toEqual(
      [...TIERS].sort(),
    );
  });
});

describe("rankTiersByViews", () => {
  it("compares a song only with its own group", () => {
    const songs = [
      { ...createSong("A", "big"), originCountry: "US", viewCount: 9_000_000 },
      { ...createSong("B", "mid"), originCountry: "US", viewCount: 5_000_000 },
      { ...createSong("C", "low"), originCountry: "US", viewCount: 2_000_000 },
      { ...createSong("D", "hazai"), originCountry: "HU", viewCount: 900_000 },
      { ...createSong("E", "kicsi"), originCountry: "HU", viewCount: 1000 },
      { ...createSong("F", "apro"), originCountry: "HU", viewCount: 10 },
    ];
    const easiest = orderByDifficulty(
      rankTiersByViews(songs, ({ originCountry }) => originCountry ?? ""),
      "easy",
    ).slice(0, 2);

    expect(easiest.map(({ title }) => title)).toEqual(["big", "hazai"]);
  });
});

describe("the song list prompt", () => {
  const build = (difficulty?: Difficulty) =>
    buildSongListPrompt({
      players: 2,
      songsPerPlayer: 5,
      decade: "1990s",
      genre: "pop",
      hungarianSongMode: "mixed",
      difficulty,
      curationFocus: "",
      excludedSongs: [],
      generatedSongCount: 13,
      hungarianSongCount: 3,
      popularityTierCounts: { mainstream: 5, familiar: 5, discovery: 3 },
      requestedGenres: ["pop"],
      variationId: "test",
    });

  it("asks for one level only when a difficulty is chosen", () => {
    expect(build("easy")).toContain("Difficulty: EASY");
    expect(build("easy")).not.toContain("most obvious artist");
    expect(build("hard")).toContain("Difficulty: HARD");
    expect(build("hard")).not.toContain("exactly 5 mainstream");
  });

  it("asks for every level otherwise", () => {
    expect(build()).toContain("exactly 5 mainstream");
    expect(build("mixed")).toBe(build());
  });
});

describe("artist mode", () => {
  const generate = (difficulty: Difficulty) =>
    generateArtistSongList({
      mode: "artist",
      artist: "Majka",
      players: 2,
      songsPerPlayer: 5,
      decade: "mixed",
      genre: "",
      hungarianSongMode: "mixed",
      difficulty,
    });

  beforeEach(() => {
    vi.mocked(findArtistTracks).mockResolvedValue([]);
  });

  it("starts an easy game with the biggest hits and leaves out rarities", () =>
    asPlayer(async () => {
      vi.mocked(getArtistCatalog).mockResolvedValue(createSongs(10));

      const { songs } = await generate("easy");

      expect(getTiers(songs.slice(0, 10))).toEqual(["mainstream"]);
      expect(getTiers(songs)).not.toContain("discovery");
    }));

  it("repeats hits rather than turning hard when they have been played", () =>
    asPlayer(async () => {
      const catalog = createSongs(10);
      vi.mocked(getArtistCatalog).mockResolvedValue(catalog);

      for (const song of catalog.slice(0, 18)) {
        await addPlayedArtistSong("majka", song);
      }

      const songList = await generate("easy");

      expect(songList.songs.length).toBeGreaterThanOrEqual(10);
      expect(getTiers(songList.songs)).not.toContain("discovery");
      expect(songList.startsNewArtistCycle).toBe(true);
    }));

  it("uses every song of an artist with a short list", () =>
    asPlayer(async () => {
      vi.mocked(getArtistCatalog).mockResolvedValue(createSongs(4));

      expect((await generate("hard")).songs).toHaveLength(12);
    }));
});
