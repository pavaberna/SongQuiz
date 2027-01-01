import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  runWithAuthenticatedUser,
  startGameSetup,
} from "../src/lib/requestContext";
import {
  endGame,
  pauseGame,
  prepareGameSession,
  resumeGame,
  startNextRound,
  submitAnswer,
} from "../src/services/gameSessionService";
import { readCurrentGameSession } from "../src/services/gameSessionStore";
import { generateTextWithFallback } from "../src/services/geminiClient";
import { saveCurrentSongList, saveCurrentSongListFile } from "../src/services/songListStore";
import type { AuthUser } from "../src/types/auth";
import type { GenerateSongListParams } from "../src/types/song";
import { GameReplacedError } from "../src/utils/appError";
import { createSong } from "./helpers/game";

vi.mock("../src/services/geminiClient", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  generateTextWithFallback: vi.fn(),
}));

const request = {
  decade: "1990s",
  genre: "pop",
  hungarianSongMode: "mixed",
  language: "hu",
  mode: "classic",
  players: 1,
  songsPerPlayer: 2,
} as GenerateSongListParams;

function createDevices() {
  const user = { googleSubject: randomUUID() } as AuthUser;

  function createDevice(clientId: string) {
    const device = {
      gameId: null as string | null,
      async prepare() {
        await device.send(async () => {
          startGameSetup();
          await saveCurrentSongListFile({
            ...(await saveCurrentSongList(request, [])),
            songs: [createSong("Queen", "Innuendo"), createSong("ABBA", "Waterloo")],
          });
        });
      },
      send: <T>(operation: () => Promise<T>) =>
        runWithAuthenticatedUser(user, operation, {
          clientId,
          gameId: device.gameId,
        }),
      async startGame() {
        device.gameId = null;
        await device.prepare();
        device.gameId = (await device.send(() => prepareGameSession(10))).session!.id;
        await device.send(startNextRound);
      },
    };

    return device;
  }

  return { car: createDevice("car"), home: createDevice("home") };
}



async function expectReplaced(operation: Promise<unknown>): Promise<void> {
  await expect(operation).rejects.toThrow(GameReplacedError);
}

describe("two devices with the same account", () => {
  it("lets only the last started game continue", async () => {
    const { car, home } = createDevices();

    await car.startGame();
    await home.startGame();

    await expectReplaced(car.send(startNextRound));
    await expectReplaced(car.send(pauseGame));
    await expectReplaced(car.send(resumeGame));
    await expectReplaced(car.send(() => submitAnswer("Queen Innuendo")));
    expect(await car.send(() => endGame("stop_button"))).toEqual({
      deleted: false,
    });

    const session = await home.send(readCurrentGameSession);

    expect(session.id).toBe(home.gameId);
    expect(session.status).toBe("in_progress");
    expect(session.players[0].score).toBe(0);
  });

  it("does not disturb a game by opening the page elsewhere", async () => {
    const { car, home } = createDevices();

    await car.startGame();
    home.gameId = (await home.send(readCurrentGameSession)).id;

    await car.send(() => submitAnswer("Nem tudom."));
    expect((await car.send(startNextRound)).rounds).toHaveLength(1);
  });

  it("moves the game to the device that resumes it", async () => {
    const { car, home } = createDevices();

    await car.startGame();
    home.gameId = car.gameId;
    await home.send(resumeGame);

    await expectReplaced(car.send(startNextRound));
    await expect(home.send(startNextRound)).resolves.toBeDefined();
  });

  it("keeps the other game when a setup is stopped at the questions", async () => {
    const { car, home } = createDevices();

    await car.startGame();
    await home.send(() => endGame("setup_stopped"));

    await expect(car.send(startNextRound)).resolves.toBeDefined();
  });

  it("keeps the new setup when the old game is stopped", async () => {
    const { car, home } = createDevices();

    await car.startGame();
    await home.prepare();
    await car.send(() => endGame("stop_button"));

    const result = await home.send(() => prepareGameSession(10));

    expect(result.ready).toBe(true);
    await expectReplaced(car.send(() => prepareGameSession(10)));
  });

  it("does not count an answer that was still judged when the game moved", async () => {
    const { car, home } = createDevices();
    let fail: () => void = () => undefined;

    vi.mocked(generateTextWithFallback).mockReturnValue(
      new Promise((_, reject) => {
        fail = () => reject(new Error("offline"));
      }),
    );
    await car.startGame();
    home.gameId = car.gameId;

    const answer = car.send(() =>
      submitAnswer("valami más", undefined, undefined, undefined, "always"),
    );

    await vi.waitFor(() => expect(generateTextWithFallback).toHaveBeenCalled());
    await home.send(resumeGame);
    fail();
    await expectReplaced(answer);
    expect((await home.send(readCurrentGameSession)).rounds).toHaveLength(0);
  });

  it("lets a reloaded page stop its own game", async () => {
    const { car, home } = createDevices();

    await car.startGame();
    home.gameId = car.gameId;
    expect(await home.send(() => endGame("stop_button"))).toEqual({
      deleted: true,
    });
    await expectReplaced(car.send(startNextRound));
  });
});
