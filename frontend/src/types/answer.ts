import type { GamePlayer, GameRound } from "./game";

export type AnswerJudgeResult = {
  artistCorrect: boolean;
  perfectMatch: boolean;
  reason: string;
  titleCorrect: boolean;
  /** Which judge decided the points: skip, local, gemini_text or gemini_audio. */
  source?: string;
  /** The audio judge's explanation, when it ran. */
  audioReason?: string;
};

export type AnswerSession = {
  currentRound: GameRound | null;
  id: string;
  players: GamePlayer[];
  status: "in_progress" | "finished";
};

export type SubmitAnswerResult = {
  correctAnswer: {
    artist: string;
    title: string;
    year?: number;
  };
  judgeResult: AnswerJudgeResult;
  playerId: number;
  pointsAwarded: number;
  session: AnswerSession;
  skipped: boolean;
};

export type AnswerVoiceInstruction = {
  key:
    | "answer_artist_correct"
    | "answer_both_correct"
    | "answer_none_correct"
    | "answer_perfect"
    | "answer_skipped"
    | "answer_title_correct"
    | "answer_title_miss";
  params: {
    correctArtist: string;
    correctTitle: string;
    points: number;
  };
};

export type SubmitAudioAnswerResponse = {
  result: SubmitAnswerResult;
  transcript: string;
  voice: AnswerVoiceInstruction;
};
