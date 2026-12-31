import type { SetupTranscriptionContext } from "./gameSetup";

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
      componentStack?: string;
      createdAt: string;
      kind: "error";
      message: string;
      source: string;
      stack?: string;
      userAgent?: string;
    };

export type GameLogUserSummary = {
  email: string;
  entryCount: number;
  lastEntryAt: string | null;
  name: string | null;
  userStorageKey: string;
};
