import type { AppErrorCode } from "../utils/appError";
import type { JudgeSongAnswerResult } from "./answer";
import type { PrepareGameStage } from "./game";
import type { GenerateSongListParams, SongPopularityTier } from "./song";
import type { GenreInterpretation } from "../services/genreInterpretationService";

export type SetupTranscriptLogEntry = {
  accepted: boolean;
  context: "player_count" | "decade" | "genre" | "artist" | "confirmation";
  createdAt: string;
  kind: "setup_transcript";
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
  appVersion?: string;
  componentStack?: string;
  createdAt: string;
  kind: "error";
  message: string;
  method?: string;
  path?: string;
  phase?: string;
  round?: LoggedRound;
  source: string;
  stack?: string;
  statusCode?: number;
  userAgent?: string;
};

export type LoggedRound = {
  roundNumber: number;
  playerId: number;
  artist: string;
  title: string;
  youtubeId: string | null;
};

export const gamePauseReasons = [
  "button",
  "page_hidden",
  "page_left",
  "page_reloaded",
  "offline",
  "error",
] as const;

export type GamePauseLogEntry = {
  createdAt: string;
  kind: "game_paused";
  phase: string;
  reason: (typeof gamePauseReasons)[number];
  round: LoggedRound;
};

export type GameResumeLogEntry = {
  createdAt: string;
  kind: "game_resumed";
  phase: string;
  round: LoggedRound;
};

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
  source: "initial" | "knowledge" | "web_search" | "artist_catalog";
  request: GenerateSongListParams;
  genreInterpretation: GenreInterpretation | null;
  effectiveHungarianSongMode: GenerateSongListParams["hungarianSongMode"];
  targetSongCount: number;
  requestedSongCount: number;
  excludedSongCount: number;
  model?: string;
  durationMs: number;
  generatedSongs: LoggedSong[];
  rejectedByGenre: LoggedSong[];
  rejectedByOrigin: LoggedSong[];
  rejectedByPeriod?: LoggedSong[];
  rejectedAsRecent?: LoggedSong[];
  rejectedOther?: LoggedSong[];
  duplicateCount: number;
  returnedSongCount: number;
  error?: string;
};

export type YoutubeLookupLogResult = {
  artist: string;
  title: string;
  result: "cache" | "youtube" | "failed" | "recently_played";
  youtubeId?: string | null;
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
  failureReason?: AppErrorCode;
  durationMs: number;
};

export type GameStartLogEntry = {
  createdAt: string;
  kind: "game_start";
  appVersion: string;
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

export type SongReplacementSource =
  | "song_list"
  | "database"
  | "youtube_lookup"
  | "generated"
  | "recently_played"
  | "any_database_song";

export type SongReplacedLogEntry = {
  createdAt: string;
  kind: "song_replaced";
  gameId: string;
  roundNumber: number;
  playerId: number;
  errorCode: number;
  failedSong: LoggedSong;
  replacementSong: LoggedSong;
  source: SongReplacementSource;
};

export type AnswerRecordingInfo = {
  microphoneOpenMs: number;
  microphoneOpenedEarly: boolean;
  recordingMs: number;
  firstSpeechMs: number | null;
  maxLevel: number;
  audioBytes: number;
  microphoneLabel: string;
  device: string;
  attempt?: number;
  earlySound?: boolean;
  inputSilent?: boolean;
  noiseLevel?: number;
  unclearSound?: boolean;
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
  textJudge?: JudgeSongAnswerResult;
  audioJudge?: JudgeSongAnswerResult | { error: string };
  judgeResult: JudgeSongAnswerResult;
  pointsAwarded: number;
  playerScoreAfter?: number;
  recording?: AnswerRecordingInfo;
};

export const gameEndCommandReasons = [
  "stop_button",
  "home_button",
  "setup_stopped",
  "setup_failed",
] as const;

export type GameEndCommandReason =
  | (typeof gameEndCommandReasons)[number]
  | "unknown";

export type GameEndLogEntry = {
  createdAt: string;
  kind: "game_end";
  gameId: string;
  reason:
    | "all_songs_played"
    | "no_songs_left"
    | "finished_by_command"
    | "replaced_by_new_game"
    | GameEndCommandReason;
  statusBefore?: string;
  songsPlanned?: number;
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
  | SongReplacedLogEntry
  | AnswerLogEntry
  | GameEndLogEntry
  | GamePauseLogEntry
  | GameResumeLogEntry;

export type GameLogEvent = GameLogEntry extends infer Entry
  ? Entry extends { createdAt: string }
    ? Omit<Entry, "createdAt">
    : never
  : never;

export type GameLogUserSummary = {
  email: string;
  entryCount: number;
  gamesFinished: number;
  gamesStarted: number;
  lastPlayedAt: string | null;
  name: string | null;
  userStorageKey: string;
};

export type AdminErrorEntry = Pick<
  ErrorLogEntry,
  | "appVersion"
  | "createdAt"
  | "message"
  | "path"
  | "phase"
  | "round"
  | "source"
  | "statusCode"
  | "userAgent"
> & { player: string };
