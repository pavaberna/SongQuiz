import { GameSession } from "./game";

export type JudgeSongAnswerParams = {
  playerAnswer: string;
  correctArtist: string;
  correctTitle: string;
  titleOnly?: boolean;
};

export type JudgeSongAnswerFromAudioParams = {
  audio: Buffer;
  audioMimeType: string;
  transcript: string;
  titleOnly?: boolean;
  correctArtist: string;
  correctTitle: string;
};

export type JudgeSource = "skip" | "local" | "gemini_text" | "gemini_audio";

export type JudgeSongAnswerResult = {
  artistCorrect: boolean;
  titleCorrect: boolean;
  perfectMatch: boolean;
  reason: string;
  source?: JudgeSource;
  audioReason?: string;
  model?: string;
  durationMs?: number;
};

export type AnswerTranscription = {
  durationMs: number;
  model: string;
};

export type OfflineJudging = "matched" | "always";

export type AnswerAudio = {
  buffer: Buffer;
  mimeType: string;
};

export type SubmitAnswerResult = {
  session: GameSession;
  playerId: number;
  pointsAwarded: number;
  skipped: boolean;
  judgeResult: JudgeSongAnswerResult;
  correctAnswer: {
    artist: string;
    title: string;
    year?: number;
  };
};
