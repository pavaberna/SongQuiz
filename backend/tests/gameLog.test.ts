import { describe, expect, it } from "vitest";
import { isGameLogEntry } from "../src/services/gameLogService";
import { readGameLog } from "../src/services/gameLogStore";
import {
  createGameSessionFromCurrentSongList,
  endGame,
  finishGame,
  handleGameCommand,
  startNextRound,
} from "../src/services/gameSessionService";
import { saveCurrentGameSession } from "../src/services/gameSessionStore";
import { saveCurrentSongListFile } from "../src/services/songListStore";
import { asPlayer, createSession, createSong } from "./helpers/game";

async function readEnds() {
  return (await readGameLog()).filter((entry) => entry.kind === "game_end");
}

const songs = [createSong("A", "B"), createSong("C", "D")];

describe("game log", () => {
  it("records why an unfinished game ended", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(createSession(songs));
      await startNextRound();
      await handleGameCommand("end", "stop_button");

      expect(await readEnds()).toMatchObject([
        {
          gameId: "test-game",
          reason: "stop_button",
          roundsPlayed: 0,
          songsPlanned: 2,
          statusBefore: "in_progress",
        },
      ]);
    }));

  it("records the end of a game only once", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(createSession(songs));
      await finishGame();
      await endGame("stop_button");
      await endGame("stop_button");

      expect(await readEnds()).toMatchObject([
        { reason: "finished_by_command" },
      ]);
    }));

  it("records the game that a new one replaces", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(createSession(songs));
      await saveCurrentSongListFile({
        generatedAt: new Date().toISOString(),
        generatedSongCount: 6,
        targetSongCount: 3,
        request: {
          decade: "1990s",
          genre: "pop",
          hungarianSongMode: "mixed",
          language: "hu",
          mode: "classic",
          players: 1,
          songsPerPlayer: 3,
        },
        songs: Array.from({ length: 6 }, (_, index) =>
          createSong(`Artist ${index}`, `Title ${index}`),
        ),
      });
      await createGameSessionFromCurrentSongList();

      expect(await readEnds()).toMatchObject([
        { gameId: "test-game", reason: "replaced_by_new_game" },
      ]);
      expect((await readGameLog()).at(-1)).toMatchObject({
        appVersion: "dev",
        kind: "game_start",
      });
    }));
});

describe("isGameLogEntry", () => {
  const round = {
    artist: "ABBA",
    playerId: 1,
    roundNumber: 2,
    title: "Waterloo",
    youtubeId: "x",
  };
  const pause = {
    createdAt: "2026-12-31T12:00:00.000Z",
    kind: "game_paused",
    phase: "playing",
    reason: "page_hidden",
    round,
  };
  const error = {
    appVersion: "abc",
    createdAt: "2026-12-31T12:00:00.000Z",
    kind: "error",
    message: "YouTube player error",
    round,
    source: "playback",
  };

  it("accepts pauses, resumes and errors with their song", () => {
    expect(isGameLogEntry(pause)).toBe(true);
    expect(isGameLogEntry({ ...pause, kind: "game_resumed" })).toBe(true);
    expect(isGameLogEntry(error)).toBe(true);
  });

  it("refuses unknown reasons and damaged rounds", () => {
    expect(isGameLogEntry({ ...pause, reason: "bored" })).toBe(false);
    expect(isGameLogEntry({ ...pause, round: undefined })).toBe(false);
    expect(isGameLogEntry({ ...error, round: { artist: 1 } })).toBe(false);
  });
});
