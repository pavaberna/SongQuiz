import type { SetupTranscriptionContext } from "./gameSetup";

// Entries the frontend posts. Answers, song preparation and game events are
// logged by the backend.
export type GameLogEntry =
  | {
      accepted: boolean;
      createdAt: string;
      kind: "setup_transcript";
      context: SetupTranscriptionContext;
      transcript: string;
      /** What the parser read from the transcript; null when rejected. */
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
