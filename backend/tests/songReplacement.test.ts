import type { Track } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startNextRound, submitAnswer } from "../src/services/gameSessionService";
import {
  readCurrentGameSession,
  saveCurrentGameSession,
} from "../src/services/gameSessionStore";
import { readSongHistory } from "../src/services/songHistoryStore";
import { saveCurrentSongListFile } from "../src/services/songListStore";
import { replaceUnplayableSong } from "../src/services/songReplacementService";
import {
  findCachedTracksByYearRange,
  deleteUnplayableTrack,
} from "../src/services/trackRepository";
import { isYoutubeVideoEmbeddable } from "../src/services/youtubeService";
import type { GameSong } from "../src/types/game";
import type { CurrentSongListFile } from "../src/types/song";
import { generateSongList } from "../src/services/geminiMusicCurator";
import { enrichSongWithCacheOrYoutube } from "../src/services/songListEnricher";
import { asPlayer, createSession, createSong } from "./helpers/game";

vi.mock("../src/services/trackRepository");
vi.mock("../src/services/geminiMusicCurator");
vi.mock("../src/services/songListEnricher", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  enrichSongWithCacheOrYoutube: vi.fn(),
}));
vi.mock("../src/services/youtubeService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isYoutubeVideoEmbeddable: vi.fn(),
}));

const deleteTrack = vi.mocked(deleteUnplayableTrack);
const cachedTracks = vi.mocked(findCachedTracksByYearRange);
const embeddable = vi.mocked(isYoutubeVideoEmbeddable);

const generate = vi.mocked(generateSongList);
const lookUp = vi.mocked(enrichSongWithCacheOrYoutube);

const failing = createSong("Irigy Hónaljmirigy", "Numerakirály");
const next = createSong("Queen", "Innuendo");
const spare = createSong("ABBA", "Waterloo");
const withoutVideo = { ...spare, youtubeId: null, duration: null };

function asTrack(song: GameSong): Track {
  return { ...song, viewCount: null, originCountry: null } as unknown as Track;
}

async function startGame(listSongs: GameSong[], gameSongs = [failing, next]) {
  await saveCurrentSongListFile({
    targetSongCount: gameSongs.length,
    request: {
      players: 2,
      decade: "1990s",
      genre: "mindegy",
      hungarianSongMode: "mixed",
      songsPerPlayer: 1,
    },
    songs: listSongs,
  } as unknown as CurrentSongListFile);
  await saveCurrentGameSession({
    ...createSession(
      gameSongs.map((song) => ({ ...song })),
      { players: 2 },
    ),
    genre: "mindegy",
  });
  await startNextRound();
}

beforeEach(() => {
  deleteTrack.mockReset().mockResolvedValue(undefined);
  cachedTracks.mockReset().mockResolvedValue([]);
  embeddable.mockReset().mockResolvedValue(true);
  generate.mockReset().mockResolvedValue([]);
  lookUp.mockReset().mockImplementation(async (song) => {
    song.youtubeId = `found-${song.title}`;
    song.duration = 200;
    return "youtube";
  });
});

describe("replaceUnplayableSong", () => {
  it("gives the same player a spare song without touching the points", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound).toMatchObject({
        roundNumber: 1,
        currentPlayer: { id: 1, score: 0 },
        currentSong: { title: "Waterloo" },
        status: "playing",
      });
      expect(session.songs.map(({ title }) => title)).toEqual([
        "Waterloo",
        "Innuendo",
      ]);
      expect(deleteTrack).toHaveBeenCalledWith(failing.youtubeId);
      expect((await readSongHistory()).map(({ title }) => title)).toContain(
        "Waterloo",
      );

      expect((await submitAnswer("ABBA Waterloo")).pointsAwarded).toBe(25);
      expect((await startNextRound()).currentRound).toMatchObject({
        currentPlayer: { id: 2 },
        currentSong: { title: "Innuendo" },
      });
    }));

  it("uses the database when the song list has no spare", () =>
    asPlayer(async () => {
      await startGame([failing, next]);
      cachedTracks.mockResolvedValue([
        asTrack(spare),
      ]);

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));

  it("looks up a listed song that has no video yet", () =>
    asPlayer(async () => {
      await startGame([failing, next, withoutVideo]);
      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.youtubeId).toBe(
        "found-Waterloo",
      );
      expect(generate).not.toHaveBeenCalled();
    }));

  it("asks for a new song when nothing else is left", () =>
    asPlayer(async () => {
      await startGame([failing, next]);
      generate.mockResolvedValue([spare]);

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));

  it("prefers a song of another genre to a shorter game", () =>
    asPlayer(async () => {
      await startGame([failing, next]);
      generate.mockRejectedValue(new Error("no Gemini"));
      cachedTracks.mockImplementation(async (minimumYear) =>
        minimumYear === undefined ? [asTrack({ ...spare, year: 1974 })] : [],
      );

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));

  it("keeps the game unchanged when no replacement exists, so it can be retried", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      const before = await readCurrentGameSession();
      embeddable.mockResolvedValue(false);

      await expect(
        replaceUnplayableSong(failing.youtubeId!, 150),
      ).rejects.toMatchObject({ code: "not_enough_songs" });
      expect(await readCurrentGameSession()).toEqual(before);

      embeddable.mockResolvedValue(true);
      const session = await replaceUnplayableSong(failing.youtubeId!, 150);
      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));

  it("gives every player the configured number of songs even when each first video fails", () =>
    asPlayer(async () => {
      const gameSongs = Array.from({ length: 6 }, (_, index) =>
        createSong(`Artist ${index}`, `Song ${index}`),
      );
      let newSongNumber = 0;
      generate.mockImplementation(async () => [
        createSong("New", `Replacement ${++newSongNumber}`),
      ]);
      await startGame(gameSongs, gameSongs);
      const turns: Record<number, number> = {};

      for (;;) {
        const { currentRound } = await readCurrentGameSession();
        await replaceUnplayableSong(currentRound!.currentSong.youtubeId!, 150);
        turns[currentRound!.currentPlayer.id] =
          (turns[currentRound!.currentPlayer.id] ?? 0) + 1;
        await submitAnswer("passz");

        if ((await readCurrentGameSession()).status === "finished") {
          break;
        }

        await startNextRound();
      }

      expect(turns).toEqual({ 1: 3, 2: 3 });
    }));

  it("never brings back a video that failed in this game", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      await replaceUnplayableSong(failing.youtubeId!, 150);
      cachedTracks.mockResolvedValue([asTrack(failing), asTrack(spare)]);

      await expect(
        replaceUnplayableSong(spare.youtubeId!, 150),
      ).rejects.toMatchObject({ code: "not_enough_songs" });
    }));

  it("ignores a late error of another video", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      const before = await readCurrentGameSession();

      expect(await replaceUnplayableSong("old-video", 150)).toEqual(before);
      expect(deleteTrack).not.toHaveBeenCalled();
    }));

  it("deletes the video after every kind of player error", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      const session = await replaceUnplayableSong(failing.youtubeId!, 5);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
      expect(deleteTrack).toHaveBeenCalledWith(failing.youtubeId);
    }));

  it("still replaces the song when the database is unreachable", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      deleteTrack.mockRejectedValue(new Error("no database"));

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));
});
