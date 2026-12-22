import type { AppErrorCode } from "../utils/appError";
import type { JudgeSongAnswerResult } from "./answer";
import type { PrepareGameStage } from "./game";
import type { GenerateSongListParams, SongPopularityTier } from "./song";
import type { GenreInterpretation } from "../services/genreInterpretationService";

// Entries posted by the frontend (validated in gameLogService).

export type SetupTranscriptLogEntry = {
  accepted: boolean;
  context: "player_count" | "decade" | "genre" | "artist" | "confirmation";
  createdAt: string;
  kind: "setup_transcript";
  /** What the parser read from the transcript; null when it was rejected. */
  parsedValue: number | string | null;
  transcript: string;
};

export type ReplayDecisionLogEntry = {
  accepted: boolean;
  createdAt: string;
  decision: "replay" | "end" | null;
  kind: "replay_decision";
  transcript: string;
};

export type ErrorLogEntry = {
  componentStack?: string;
  createdAt: string;
  kind: "error";
  message: string;
  method?: string;
  path?: string;
  source: string;
  stack?: string;
  statusCode?: number;
  userAgent?: string;
};

// Entries written by the backend.

export type LoggedSong = {
  artist: string;
  title: string;
  year?: number;
  genres?: string[];
  popularityTier?: SongPopularityTier;
  originCountry?: string | null;
  youtubeId?: string | null;
  duration?: number | null;
};

export type SongGenerationLogEntry = {
  createdAt: string;
  kind: "song_generation";
  /**
   * initial list, a refill from Gemini's knowledge or with web search, or
   * artist_catalog: an artist's song list fetched for the artist mode.
   */
  source: "initial" | "knowledge" | "web_search" | "artist_catalog";
  request: GenerateSongListParams;
  /** How the requested genre was understood, and the song mode used. */
  genreInterpretation: GenreInterpretation | null;
  effectiveHungarianSongMode: GenerateSongListParams["hungarianSongMode"];
  targetSongCount: number;
  requestedSongCount: number;
  excludedSongCount: number;
  model?: string;
  durationMs: number;
  /** Everything Gemini returned, before filtering. */
  generatedSongs: LoggedSong[];
  rejectedByGenre: LoggedSong[];
  /** Songs whose origin contradicted the effective song mode. */
  rejectedByOrigin: LoggedSong[];
  /** Songs whose year fell outside the requested music period. */
  rejectedByPeriod?: LoggedSong[];
  /** Songs played recently or already in the song list. */
  rejectedAsRecent?: LoggedSong[];
  /** Artist catalog: songs credited to another artist, or repeated titles. */
  rejectedOther?: LoggedSong[];
  duplicateCount: number;
  /** Songs kept after the genre, duplicate and history filters. */
  returnedSongCount: number;
  error?: string;
};

export type YoutubeLookupLogResult = {
  artist: string;
  title: string;
  /** recently_played: the video belongs to a recently played song, so it was dropped. */
  result: "cache" | "youtube" | "failed" | "recently_played";
  youtubeId?: string | null;
  /** Artist and title after the YouTube match, when they changed. */
  matchedArtist?: string;
  matchedTitle?: string;
  error?: string;
};

export type SongPreparationLogEntry = {
  createdAt: string;
  kind: "song_preparation";
  stage: PrepareGameStage;
  playableBefore: number;
  playableAfter: number;
  targetSongCount: number;
  youtubeLookups?: YoutubeLookupLogResult[];
  youtubeQuotaExceeded?: boolean;
  refillAddedSongs?: number;
  databaseAddedSongs?: LoggedSong[];
  ready: boolean;
  canContinue: boolean;
  /** Why the game could not start, when every source was tried. */
  failureReason?: AppErrorCode;
  durationMs: number;
};

export type GameStartLogEntry = {
  createdAt: string;
  kind: "game_start";
  gameId: string;
  request: GenerateSongListParams;
  players: number;
  songs: LoggedSong[];
};

export type RoundStartLogEntry = {
  createdAt: string;
  kind: "round_start";
  gameId: string;
  roundNumber: number;
  playerId: number;
  song: LoggedSong;
  startOffsetSeconds: number;
  clipDurationSeconds: number;
};

/** Facts about the answer recording, sent by the browser. */
export type AnswerRecordingInfo = {
  /** Time getUserMedia took; 0 when the microphone was opened before the clip ended. */
  microphoneOpenMs: number;
  microphoneOpenedEarly: boolean;
  recordingMs: number;
  /** First sound above the speech threshold, from the recorder start. */
  firstSpeechMs: number | null;
  /** Loudest level (speech threshold 0.02). */
  maxLevel: number;
  audioBytes: number;
  /** The browser's microphone name, e.g. a Bluetooth headset. */
  microphoneLabel: string;
  /** e.g. "touch Android Chrome". */
  device: string;
};

export type AnswerLogEntry = {
  createdAt: string;
  kind: "answer";
  gameId?: string;
  language?: string;
  roundNumber: number;
  playerId: number;
  transcript: string;
  transcriptionMs?: number;
  transcriptionModel?: string;
  correctArtist: string;
  correctTitle: string;
  skipped: boolean;
  /** Verdict from the transcript (local match or Gemini text judge). */
  textJudge?: JudgeSongAnswerResult;
  /** Second opinion from the recorded audio, when it ran. */
  audioJudge?: JudgeSongAnswerResult | { error: string };
  /** Final verdict that decided the points. */
  judgeResult: JudgeSongAnswerResult;
  pointsAwarded: number;
  playerScoreAfter?: number;
  recording?: AnswerRecordingInfo;
};

export type GameEndLogEntry = {
  createdAt: string;
  kind: "game_end";
  gameId: string;
  reason: "all_songs_played" | "no_songs_left" | "finished_by_command";
  roundsPlayed: number;
  scores: { playerId: number; score: number }[];
};

export type GameLogEntry =
  | SetupTranscriptLogEntry
  | ReplayDecisionLogEntry
  | ErrorLogEntry
  | SongGenerationLogEntry
  | SongPreparationLogEntry
  | GameStartLogEntry
  | RoundStartLogEntry
  | AnswerLogEntry
  | GameEndLogEntry;

/** A backend-written entry without its timestamp; logGameEvent adds it. */
export type GameLogEvent = GameLogEntry extends infer Entry
  ? Entry extends { createdAt: string }
    ? Omit<Entry, "createdAt">
    : never
  : never;

export type GameLogUserSummary = {
  email: string;
  entryCount: number;
  lastEntryAt: string | null;
  name: string | null;
  userStorageKey: string;
};
