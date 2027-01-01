import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  endGame,
  finishGame,
  getGameSummary,
  handleReplayDecision,
  pauseGame,
  resumeGame,
  startNextRound,
  submitAnswer,
} from "../src/services/gameSessionService";
import {
  readCurrentGameSession,
  saveCurrentGameSession,
} from "../src/services/gameSessionStore";
import { generateTextWithFallback } from "../src/services/geminiClient";
import { createAnswerVoiceInstruction } from "../src/services/voice/gameVoiceService";
import { asPlayer, createSession, createSong } from "./helpers/game";

vi.mock("../src/services/geminiClient", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  generateTextWithFallback: vi.fn(),
}));

const gemini = vi.mocked(generateTextWithFallback);
const audio = { buffer: Buffer.from("audio"), mimeType: "audio/webm" };

function createPendingRequest() {
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<never>((_, rejectPromise) => {
    reject = rejectPromise;
  });

  return { promise, reject: (error: Error) => reject(error) };
}

beforeEach(() => {
  gemini.mockReset();
  gemini.mockRejectedValue(new Error("Gemini is not available in this test."));
});

describe("a classic game", () => {
  it("alternates the players, adds up the points and ends", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(
        createSession(
          [
            createSong("Queen", "Innuendo"),
            createSong("ABBA", "Waterloo"),
            createSong("Blur", "Song 2"),
            createSong("Muse", "Uprising"),
          ],
          { players: 2 },
        ),
      );

      const turns: [number, number][] = [];

      for (const answer of [
        "Queen Innuendo",
        "Nem tudom.",
        "Blur, Song 2",
        "Muse Uprising",
      ]) {
        const session = await startNextRound();
        turns.push([
          session.currentRound!.roundNumber,
          session.currentRound!.currentPlayer.id,
        ]);
        await submitAnswer(answer);
      }

      expect(turns).toEqual([
        [1, 1],
        [1, 2],
        [2, 1],
        [2, 2],
      ]);
      expect(gemini).not.toHaveBeenCalled();

      const summary = await getGameSummary();
      expect(summary.status).toBe("finished");
      expect(summary.players.map((player) => player.score)).toEqual([50, 25]);
      expect(summary.winnerIds).toEqual([1]);
      expect(summary.roundsPlayed).toBe(2);
      await expect(startNextRound()).rejects.toThrow("already finished");
    }));

  it("names every winner of a tie", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(
        createSession(
          [createSong("Queen", "Innuendo"), createSong("ABBA", "Waterloo")],
          { players: 2 },
        ),
      );

      for (const answer of ["Queen Innuendo", "ABBA Waterloo"]) {
        await startNextRound();
        await submitAnswer(answer);
      }

      expect((await getGameSummary()).winnerIds).toEqual([1, 2]);
    }));

  it("keeps the clip inside the song", () =>
    asPlayer(async () => {
      const songs = Array.from({ length: 30 }, (_, index) =>
        createSong(`Artist ${index}`, `Title ${index}`),
      );
      await saveCurrentGameSession(createSession(songs));

      for (let index = 0; index < songs.length; index++) {
        const { currentRound } = await startNextRound();
        expect(currentRound!.startOffset).toBeGreaterThanOrEqual(0);
        expect(
          currentRound!.startOffset + currentRound!.clipDuration,
        ).toBeLessThan(200);
        await submitAnswer("pass");
      }
    }));
});

describe("submitAnswer", () => {
  async function startWith(artist: string, title: string, mode?: "artist") {
    await saveCurrentGameSession(
      createSession([createSong(artist, title), createSong("X", "Y")], {
        mode,
      }),
    );
    await startNextRound();
  }

  it("does not ask Gemini about a plain pass", () =>
    asPlayer(async () => {
      await startWith("The Strokes", "Reptilia");
      const result = await submitAnswer("Nem tudom.", audio);

      expect(result).toMatchObject({ pointsAwarded: 0, skipped: true });
      expect(createAnswerVoiceInstruction(result).key).toBe("answer_skipped");
      expect(gemini).not.toHaveBeenCalled();
    }));

  it("gives points for an artist named next to a pass phrase", () =>
    asPlayer(async () => {
      await startWith("Depeche Mode", "Enjoy the Silence");
      gemini.mockResolvedValueOnce({
        text: JSON.stringify({
          artistQuote: "Depeche Mode",
          titleQuote: "",
          artistCorrect: true,
          titleCorrect: false,
          fullArtistMatch: true,
          fullTitleMatch: false,
          reason: "test",
        }),
        model: "test-model",
      } as Awaited<ReturnType<typeof generateTextWithFallback>>);

      expect(await submitAnswer("Nem tudom. Depeche Mode.")).toMatchObject({
        pointsAwarded: 10,
        skipped: false,
      });
    }));

  it("gives nothing for silence even when the title is a pass phrase", () =>
    asPlayer(async () => {
      await startWith("X", "Pass");

      expect(await submitAnswer("pass")).toMatchObject({
        pointsAwarded: 0,
        skipped: true,
      });
    }));

  it("returns the first result when the same answer arrives twice", () =>
    asPlayer(async () => {
      await startWith("Queen", "Innuendo");
      await submitAnswer("Queen Innuendo");
      const repeated = await submitAnswer("Nem tudom.");

      expect(repeated.pointsAwarded).toBe(25);
      expect(repeated.session.players[0].score).toBe(25);
      expect(repeated.session.rounds).toHaveLength(1);
    }));

  it("scores exact words without Gemini only when it is allowed", () =>
    asPlayer(async () => {
      await startWith("Queen", "Innuendo");
      await expect(submitAnswer("a Queen valamije")).rejects.toThrow();

      const result = await submitAnswer(
        "a Queen valamije",
        audio,
        undefined,
        undefined,
        "matched",
      );

      expect(result.pointsAwarded).toBe(10);
      expect(result.judgeResult.source).toBe("local");
    }));

  it("does not give zero points without Gemini until the last attempt", () =>
    asPlayer(async () => {
      await startWith("Queen", "Innuendo");
      const submit = (offlineJudging: "matched" | "always") =>
        submitAnswer("kvín", audio, undefined, undefined, offlineJudging);

      await expect(submit("matched")).rejects.toThrow();
      expect((await submit("always")).pointsAwarded).toBe(0);
    }));

  it("counts an answer once when it is sent again during the judging", () =>
    asPlayer(async () => {
      await startWith("Queen", "Innuendo");
      const judging = createPendingRequest();
      gemini.mockReturnValueOnce(judging.promise);
      const slow = submitAnswer(
        "a Queen valamije",
        undefined,
        undefined,
        undefined,
        "always",
      );
      await vi.waitFor(() => expect(gemini).toHaveBeenCalled());

      expect((await submitAnswer("Queen Innuendo")).pointsAwarded).toBe(25);
      judging.reject(new Error("too slow"));

      expect((await slow).pointsAwarded).toBe(25);
      const session = await readCurrentGameSession();
      expect(session.players[0].score).toBe(25);
      expect(session.rounds).toHaveLength(1);
    }));

  it("keeps the pause that arrives during the judging", () =>
    asPlayer(async () => {
      await startWith("Queen", "Innuendo");
      const judging = createPendingRequest();
      gemini.mockReturnValueOnce(judging.promise);
      const slow = submitAnswer(
        "a Queen valamije",
        undefined,
        undefined,
        undefined,
        "always",
      );
      await vi.waitFor(() => expect(gemini).toHaveBeenCalled());
      await pauseGame();
      judging.reject(new Error("too slow"));

      expect((await slow).session.status).toBe("paused");
    }));

  it("leaves the round open when judging fails", () =>
    asPlayer(async () => {
      await startWith("Queen", "Innuendo");
      await expect(submitAnswer("valami más")).rejects.toThrow();

      const session = await readCurrentGameSession();
      expect(session.currentRound!.status).not.toBe("completed");
      expect((await submitAnswer("Queen Innuendo")).pointsAwarded).toBe(25);
    }));

  it("asks for the title only in artist mode", () =>
    asPlayer(async () => {
      await startWith("Drake", "Passionfruit", "artist");
      const result = await submitAnswer("Passionfruit");

      expect(result).toMatchObject({ pointsAwarded: 10, skipped: false });
      expect(createAnswerVoiceInstruction(result).key).toBe("answer_title_hit");
    }));
});

describe("game commands", () => {
  it("pauses, resumes and keeps the open round", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(
        createSession([createSong("A", "B"), createSong("C", "D")]),
      );
      const { currentRound } = await startNextRound();

      expect((await pauseGame()).status).toBe("paused");
      await expect(startNextRound()).rejects.toThrow("paused");
      expect((await resumeGame()).status).toBe("in_progress");
      expect((await startNextRound()).currentRound).toEqual(currentRound);
    }));

  it("can be replayed even after the server deleted it", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(createSession([createSong("A", "B")]));
      await finishGame();
      expect(await handleReplayDecision("Igen!")).toEqual({
        decision: "replay",
      });

      await endGame();
      expect(await handleReplayDecision("Igen!")).toEqual({
        decision: "replay",
      });
      await expect(handleReplayDecision("talán")).rejects.toThrow("Unknown");
    }));

  it("deletes the game when it ends", () =>
    asPlayer(async () => {
      await saveCurrentGameSession(createSession([createSong("A", "B")]));
      await endGame();

      await expect(readCurrentGameSession()).rejects.toThrow();
    }));
});
