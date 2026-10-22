import type { GameLanguage } from "./language";

export const transcriptionContexts = [
  "decade",
  "genre",
  "player_count",
  "song_answer",
  "replay_decision",
] as const;

export type TranscriptionContext = (typeof transcriptionContexts)[number];

export type TranscriptionOptions = {
  context: TranscriptionContext;
  language: GameLanguage;
  /** Vocabulary hint for song answers: the current song's metadata. */
  songHint?: {
    artist: string;
    title: string;
  };
};

export type UploadedAudioFile = {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
};
