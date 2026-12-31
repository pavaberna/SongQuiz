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
  markTrackUnplayable,
} from "../src/services/trackRepository";
import { isYoutubeVideoEmbeddable } from "../src/services/youtubeService";
import type { GameSong } from "../src/types/game";
import type { CurrentSongListFile } from "../src/types/song";
import { asPlayer, createSession, createSong } from "./helpers/game";

vi.mock("../src/services/trackRepository");
vi.mock("../src/services/youtubeService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isYoutubeVideoEmbeddable: vi.fn(),
}));

const markUnplayable = vi.mocked(markTrackUnplayable);
const cachedTracks = vi.mocked(findCachedTracksByYearRange);
const embeddable = vi.mocked(isYoutubeVideoEmbeddable);

const failing = createSong("Irigy Hónaljmirigy", "Numerakirály");
const next = createSong("Queen", "Innuendo");
const spare = createSong("ABBA", "Waterloo");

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
  markUnplayable.mockReset().mockResolvedValue(undefined);
  cachedTracks.mockReset().mockResolvedValue([]);
  embeddable.mockReset().mockResolvedValue(true);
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
      expect(markUnplayable).toHaveBeenCalledWith(failing.youtubeId);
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
        { ...spare, viewCount: null, originCountry: null } as unknown as Track,
      ]);

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));

  it("skips spares that cannot be embedded and continues with the next song", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      embeddable.mockResolvedValue(false);

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound).toMatchObject({
        currentPlayer: { id: 1 },
        currentSong: { title: "Innuendo" },
      });
      expect(session.songs).toHaveLength(1);
    }));

  it("never brings back a video that failed in this game", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      await replaceUnplayableSong(failing.youtubeId!, 150);
      const session = await replaceUnplayableSong(spare.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Innuendo");
    }));

  it("ends the game when no song is left", () =>
    asPlayer(async () => {
      await startGame([failing], [failing]);
      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session).toMatchObject({ status: "finished", currentRound: null });
    }));

  it("ignores a late error of another video", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      const before = await readCurrentGameSession();

      expect(await replaceUnplayableSong("old-video", 150)).toEqual(before);
      expect(markUnplayable).not.toHaveBeenCalled();
    }));

  it("does not mark the video after a player error that may be temporary", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      const session = await replaceUnplayableSong(failing.youtubeId!, 5);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
      expect(markUnplayable).not.toHaveBeenCalled();
    }));

  it("still replaces the song when the database is unreachable", () =>
    asPlayer(async () => {
      await startGame([failing, next, spare]);
      markUnplayable.mockRejectedValue(new Error("no database"));

      const session = await replaceUnplayableSong(failing.youtubeId!, 150);

      expect(session.currentRound!.currentSong.title).toBe("Waterloo");
    }));
});
