import { GameSession } from "./game";

export type JudgeSongAnswerParams = {
  playerAnswer: string;
  correctArtist: string;
  correctTitle: string;
  /** Artist mode: only the title counts. */
  titleOnly?: boolean;
};

export type JudgeSongAnswerFromAudioParams = {
  audio: Buffer;
  audioMimeType: string;
  /** The speech-to-text result, already judged: the same words are not judged again. */
  transcript: string;
  /** Artist mode: only the title counts. */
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
  /** Which judge decided the points. */
  source?: JudgeSource;
  /** The audio judge's explanation, when it ran. */
  audioReason?: string;
  /** Model that judged ("local" for the exact word match), for the log. */
  model?: string;
  durationMs?: number;
};

export type AnswerTranscription = {
  durationMs: number;
  model: string;
};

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
    /** Original release year as Gemini gave it; shown so players can question it. */
    year?: number;
  };
};
