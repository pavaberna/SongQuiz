import { randomUUID } from "node:crypto";
import { runWithAuthenticatedUser } from "../../src/lib/requestContext";
import type { AuthUser } from "../../src/types/auth";
import type { GameSession, GameSong } from "../../src/types/game";

export function asPlayer<T>(operation: () => Promise<T>): Promise<T> {
  return runWithAuthenticatedUser(
    { googleSubject: randomUUID() } as AuthUser,
    operation,
  );
}

export function createSong(artist: string, title: string): GameSong {
  return {
    artist,
    title,
    year: 1999,
    genres: ["pop"],
    popularityTier: "mainstream",
    youtubeId: `${artist}-${title}`,
    duration: 200,
    played: false,
  } as GameSong;
}

export function createSession(
  songs: GameSong[],
  options: { mode?: "classic" | "artist"; players?: number } = {},
): GameSession {
  return {
    id: "test-game",
    language: "hu",
    createdAt: new Date().toISOString(),
    status: "ready",
    mode: options.mode ?? "classic",
    players: Array.from({ length: options.players ?? 1 }, (_, index) => ({
      id: index + 1,
      score: 0,
    })),
    decade: "1990s",
    genre: "pop",
    currentPlayerIndex: 0,
    songs,
    roundNumber: 0,
    currentRound: null,
    rounds: [],
    events: [],
  };
}
