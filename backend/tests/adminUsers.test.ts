import type { Request, Response } from "express";
import { expect, it, vi } from "vitest";
import { runWithAuthenticatedUser } from "../src/lib/requestContext";
import { requireAdmin } from "../src/middleware/requireAdmin";
import { getRecentErrors } from "../src/services/adminErrorService";
import { getGameLogUserSummaries } from "../src/services/adminGameLogService";
import { appendGameLogEntry } from "../src/services/gameLogStore";
import { saveUserProfile } from "../src/services/userProfileStore";
import type { AuthUser } from "../src/types/auth";
import type { GameLogEntry } from "../src/types/gameLog";

function createUser(name: string): AuthUser {
  return {
    email: `${name}@example.com`,
    googleSubject: name,
    isAdmin: false,
    name,
    picture: null,
  };
}

async function addPlayer(
  name: string,
  entries: Record<string, unknown>[],
): Promise<void> {
  const user = createUser(name);

  await saveUserProfile(user);
  await runWithAuthenticatedUser(user, async () => {
    for (const entry of entries) {
      await appendGameLogEntry(entry as GameLogEntry);
    }
  });
}

it("counts the games of every player, the latest player first", async () => {
  await addPlayer("never", []);
  await addPlayer("earlier", [
    { kind: "game_start", gameId: "1", createdAt: "2026-12-01T10:00:00Z" },
    { kind: "error", message: "late", createdAt: "2026-12-30T10:00:00Z" },
  ]);
  await addPlayer("latest", [
    {
      kind: "game_end",
      gameId: "lost-start",
      reason: "all_songs_played",
      createdAt: "2026-12-02T09:00:00Z",
    },
    { kind: "game_start", gameId: "2", createdAt: "2026-12-02T10:00:00Z" },
    {
      kind: "game_end",
      gameId: "2",
      reason: "all_songs_played",
      createdAt: "2026-12-02T10:20:00Z",
    },
    { kind: "game_start", gameId: "3", createdAt: "2026-12-02T11:00:00Z" },
    { kind: "round_start", gameId: "3", createdAt: "2026-12-02T11:01:00Z" },
    {
      kind: "game_end",
      gameId: "3",
      reason: "stop_button",
      createdAt: "2026-12-02T11:05:00Z",
    },
  ]);

  expect(await getGameLogUserSummaries()).toMatchObject([
    {
      email: "latest@example.com",
      entryCount: 6,
      gamesFinished: 1,
      gamesStarted: 2,
      lastPlayedAt: "2026-12-02T11:01:00Z",
    },
    {
      email: "earlier@example.com",
      gamesFinished: 0,
      gamesStarted: 1,
      lastPlayedAt: "2026-12-01T10:00:00Z",
    },
    { email: "never@example.com", gamesStarted: 0, lastPlayedAt: null },
  ]);
});

it("lets only an admin through", () => {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const next = vi.fn();
  const check = (isAdmin: boolean) =>
    requireAdmin(
      {} as Request,
      {
        locals: { authUser: { ...createUser("player"), isAdmin } },
        status,
      } as unknown as Response,
      next,
    );

  check(false);
  expect(status).toHaveBeenCalledWith(403);
  expect(next).not.toHaveBeenCalled();
  check(true);
  expect(next).toHaveBeenCalledTimes(1);
});

it("lists the newest errors of everybody once and without the noise", async () => {
  const round = {
    artist: "A",
    playerId: 1,
    roundNumber: 2,
    title: "B",
    youtubeId: "x",
  };

  await addPlayer("first", [
    {
      kind: "error",
      message: "There is no current game session.",
      source: "backend_api",
      createdAt: "2026-12-31T12:00:00Z",
    },
    {
      kind: "error",
      message: "busy",
      path: "/api/dev/submit-answer?x=1",
      source: "backend_api",
      statusCode: 500,
      createdAt: "2026-12-31T10:00:00Z",
    },
    {
      kind: "error",
      message: "busy",
      round,
      source: "gameplay",
      createdAt: "2026-12-31T10:00:01Z",
    },
  ]);
  await addPlayer("second", [
    {
      kind: "error",
      message: "newest",
      source: "gameplay",
      createdAt: "2026-12-31T11:00:00Z",
    },
  ]);

  const errors = (await getRecentErrors()).filter(({ player }) =>
    ["first", "second"].includes(player),
  );

  expect(errors).toMatchObject([
    { message: "newest", player: "second" },
    {
      message: "busy",
      path: "/api/dev/submit-answer",
      player: "first",
      round,
      source: "gameplay",
      statusCode: 500,
    },
  ]);
});
