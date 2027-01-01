import type { SetupTranscriptionContext } from "./gameSetup";

export type LoggedRound = {
  roundNumber: number;
  playerId: number;
  artist: string;
  title: string;
  youtubeId: string | null;
};

export type GamePauseReason =
  | "button"
  | "page_hidden"
  | "page_left"
  | "page_reloaded"
  | "offline"
  | "error";

export type GameErrorDetails = {
  componentStack?: string;
  phase?: string;
  round?: LoggedRound;
};

export type GameLogEntry =
  | {
      accepted: boolean;
      createdAt: string;
      kind: "setup_transcript";
      context: SetupTranscriptionContext;
      transcript: string;
      parsedValue: number | string | null;
    }
  | {
      accepted: false;
      createdAt: string;
      decision: null;
      kind: "replay_decision";
      transcript: string;
    }
  | {
      createdAt: string;
      kind: "game_paused";
      phase: string;
      reason: GamePauseReason;
      round: LoggedRound;
    }
  | {
      createdAt: string;
      kind: "game_resumed";
      phase: string;
      round: LoggedRound;
    }
  | (GameErrorDetails & {
      appVersion: string;
      createdAt: string;
      kind: "error";
      message: string;
      source: string;
      stack?: string;
      userAgent?: string;
    });

export type GameLogUserSummary = {
  email: string;
  entryCount: number;
  gamesFinished: number;
  gamesStarted: number;
  lastPlayedAt: string | null;
  name: string | null;
  userStorageKey: string;
};
