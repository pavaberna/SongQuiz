import { beforeEach, describe, expect, it, vi } from "vitest";
import { getArtistCatalog } from "../src/services/artistCatalogService";
import {
  addPlayedArtistSong,
  readPlayedArtistTitles,
} from "../src/services/artistHistoryStore";
import { generateArtistSongList } from "../src/services/artistSongListService";
import { findArtistTracks } from "../src/services/artistTrackService";
import {
  prepareGameSession,
  startNextRound,
  submitAnswer,
} from "../src/services/gameSessionService";
import { readCurrentGameSession } from "../src/services/gameSessionStore";
import { addSongToHistory } from "../src/services/songHistoryStore";
import { findYoutubeVideoForSong } from "../src/services/youtubeService";
import type { GeneratedSong } from "../src/types/song";
import { asPlayer, createSong } from "./helpers/game";

vi.mock("../src/services/trackRepository");
vi.mock("../src/services/artistTrackService");
vi.mock("../src/services/artistCatalogService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getArtistCatalog: vi.fn(),
}));
vi.mock("../src/services/youtubeService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findYoutubeVideoForSong: vi.fn(),
}));

const findVideo = vi.mocked(findYoutubeVideoForSong);

function createCatalog(count: number): GeneratedSong[] {
  return Array.from({ length: count }, (_, index) => {
    const { artist, title, year, genres, popularityTier } = createSong(
      "Majka",
      `Song ${index + 1}`,
    );

    return { artist, title, year, genres, popularityTier };
  });
}

async function playGame(songsPerPlayer = 5, players = 2): Promise<string[]> {
  await generateArtistSongList({
    mode: "artist",
    artist: "Majka",
    players,
    songsPerPlayer,
    decade: "mixed",
    genre: "",
    hungarianSongMode: "mixed",
  });

  for (let step = 0; step < 20; step++) {
    const result = await prepareGameSession(10);

    if (result.ready) {
      break;
    }

    if (!result.canContinue) {
      throw new Error("The game could not be prepared.");
    }
  }

  const { songs } = await readCurrentGameSession();

  for (const _ of songs) {
    await startNextRound();
    await submitAnswer("passz");
  }

  expect((await readCurrentGameSession()).status).toBe("finished");

  return songs.map(({ title }) => title);
}

beforeEach(() => {
  vi.mocked(findArtistTracks).mockReset().mockResolvedValue([]);
  vi.mocked(getArtistCatalog).mockReset();
  findVideo.mockReset().mockImplementation(async ({ artist, title }) => ({
    artist,
    title,
    youtubeId: `video-${title}`,
    duration: 200,
    videoTitle: title,
    channelTitle: artist,
    description: "",
    embeddable: true,
    viewCount: 1000,
  }));
});

describe("the song cycle of an artist", () => {
  it("shortens the last game, leaves the odd song out and plays it in the next cycle", () =>
    asPlayer(async () => {
      vi.mocked(getArtistCatalog).mockResolvedValue(createCatalog(17));
      const first = await playGame();
      const second = await playGame();
      const leftOut = createCatalog(17)
        .map(({ title }) => title)
        .filter((title) => ![...first, ...second].includes(title));

      expect(first).toHaveLength(10);
      expect(second).toHaveLength(6);
      expect(new Set([...first, ...second]).size).toBe(16);
      expect(leftOut).toHaveLength(1);

      const third = await playGame();

      expect(third).toHaveLength(10);
      expect(third).toContain(leftOut[0]);

      const fourth = await playGame();

      expect(fourth.filter((title) => third.includes(title))).toEqual([]);
    }));

  it("starts a new cycle when the remaining songs have no video", () =>
    asPlayer(async () => {
      vi.mocked(getArtistCatalog).mockResolvedValue(createCatalog(14));
      const findAny = findVideo.getMockImplementation()!;
      findVideo.mockImplementation(async (song) => {
        if (Number(song.title.split(" ")[1]) > 10) {
          throw new Error("No matching playable YouTube video found");
        }

        return findAny(song);
      });

      expect(await playGame()).toHaveLength(10);
      expect(await playGame()).toHaveLength(10);
    }));

  it("does not repeat a song whose title was corrected by the YouTube lookup", () =>
    asPlayer(async () => {
      vi.mocked(getArtistCatalog).mockResolvedValue(createCatalog(8));
      const findAny = findVideo.getMockImplementation()!;
      findVideo.mockImplementation(async (song) => ({
        ...(await findAny(song)),
        title: `Corrected ${song.title}`,
      }));

      const first = await playGame(2);
      const second = await playGame(2);

      expect(new Set([...first, ...second]).size).toBe(8);
    }));

  it("ignores the history of the classic games", () =>
    asPlayer(async () => {
      vi.mocked(getArtistCatalog).mockResolvedValue(createCatalog(4));

      for (const song of createCatalog(4)) {
        await addSongToHistory(song);
      }

      expect(await playGame(2)).toHaveLength(4);
    }));

  it("remembers both the requested and the corrected title", () =>
    asPlayer(async () => {
      await addPlayedArtistSong("majka", {
        title: "Belehalok",
        requestedTitle: "Bele halok",
      });

      expect(await readPlayedArtistTitles("majka")).toEqual(
        new Set(["belehalok", "bele halok"]),
      );
    }));
});
