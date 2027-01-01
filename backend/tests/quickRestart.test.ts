import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  runWithAuthenticatedUser,
  startNewGameVersion,
} from "../src/lib/requestContext";
import {
  createGameSessionFromCurrentSongList,
  endGame,
  submitAnswer,
  startNextRound,
} from "../src/services/gameSessionService";
import {
  readCurrentGameSession,
  saveCurrentGameSession,
} from "../src/services/gameSessionStore";
import { generateTextWithFallback } from "../src/services/geminiClient";
import {
  readCurrentSongList,
  saveCurrentSongList,
  saveCurrentSongListFile,
} from "../src/services/songListStore";
import type { AuthUser } from "../src/types/auth";
import type { GenerateSongListParams } from "../src/types/song";
import { GameReplacedError } from "../src/utils/appError";
import { createSession, createSong } from "./helpers/game";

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
  songsPerPlayer: 1,
} as GenerateSongListParams;

function createUser() {
  const user = { googleSubject: randomUUID() } as AuthUser;

  return <T>(operation: () => Promise<T>) =>
    runWithAuthenticatedUser(user, operation);
}

function createGate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });

  return { open: () => open(), opened };
}

describe("a quick restart after Stop", () => {
  it("keeps the new song list when the old generation finishes later", async () => {
    const asUser = createUser();
    const gate = createGate();
    const oldGeneration = asUser(async () => {
      startNewGameVersion();
      await gate.opened;
      return saveCurrentSongList(request, [createSong("Old", "Song")]);
    });

    await asUser(() => endGame("setup_stopped"));
    await asUser(async () => {
      startNewGameVersion();
      await saveCurrentSongList(request, [createSong("New", "Song")]);
    });
    gate.open();

    await expect(oldGeneration).rejects.toThrow(GameReplacedError);
    expect(
      (await asUser(readCurrentSongList)).songs.map((song) => song.artist),
    ).toEqual(["New"]);
  });

  it("does not create a game after Stop from a running preparation", async () => {
    const asUser = createUser();
    const gate = createGate();

    await asUser(async () => {
      startNewGameVersion();
      const list = await saveCurrentSongList(request, []);
      await saveCurrentSongListFile({
        ...list,
        songs: [createSong("Queen", "Innuendo")],
      });
    });

    const oldPreparation = asUser(async () => {
      await gate.opened;
      return createGameSessionFromCurrentSongList();
    });

    await asUser(() => endGame("setup_stopped"));
    gate.open();

    await expect(oldPreparation).rejects.toThrow(GameReplacedError);
    await expect(asUser(readCurrentGameSession)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("does not bring a game back when an answer is still being judged", async () => {
    const asUser = createUser();
    const gate = createGate();

    vi.mocked(generateTextWithFallback).mockImplementation(async () => {
      await gate.opened;
      throw new Error("Gemini is not available in this test.");
    });
    await asUser(async () => {
      await saveCurrentGameSession(
        createSession([createSong("Queen", "Innuendo")]),
      );
      await startNextRound();
    });

    const oldAnswer = asUser(() =>
      submitAnswer("valami más", undefined, undefined, undefined, "always"),
    );
    await vi.waitFor(() => expect(generateTextWithFallback).toHaveBeenCalled());
    await asUser(() => endGame("stop_button"));
    gate.open();

    await expect(oldAnswer).rejects.toThrow();
    await expect(asUser(readCurrentGameSession)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("does not disturb another user", async () => {
    const asFirst = createUser();
    const asSecond = createUser();
    const gate = createGate();
    const saving = asFirst(async () => {
      await gate.opened;
      return saveCurrentSongList(request, [createSong("Muse", "Uprising")]);
    });

    await asSecond(() => endGame("stop_button"));
    gate.open();

    await expect(saving).resolves.toBeDefined();
  });
});
