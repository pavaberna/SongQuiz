import type { GameLanguage } from "./language";
import type { GameCommand } from "./gameCommand";
import type { GameSettings } from "./settings";
import type { StaticVoiceLineKey, VoiceInstruction } from "./voice";

export type GameSetupStatus =
  | "idle"
  | "speaking"
  | "recording"
  | "transcribing"
  | "generating"
  | "preparing";

export type GameSetupErrorStage =
  | "player_count"
  | "decade"
  | "genre"
  | "artist"
  | "song_generation"
  | "game_preparation"
  | "preparation_voice"
  | "first_round"
  | "round_voice";

export type ManualSetupValues = {
  decade: string;
  genre: string;
  players: number;
  /** Artist mode only: the artist as typed. */
  artist?: string;
};

export type GameSetupProps = {
  errorMessage: string | null;
  initialManualPlayers: number | null;
  isPaused: boolean;
  isSetupActive: boolean;
  language: GameLanguage;
  isVoicePlaying: boolean;
  onCommand: (command: GameCommand) => void;
  onLanguageChange: (language: GameLanguage) => void;
  onSettingsChange: (settings: GameSettings) => void;
  onManualStart: (values: ManualSetupValues) => void;
  onStart: () => void;
  setupStatus: GameSetupStatus;
  transcript: string | null;
  players: number | null;
  decade: string | null;
  genre: string | null;
  /** Artist mode: the artist the game plays. */
  artist: string | null;
  settings: GameSettings;
};

export type AskAndTranscribeOptions = {
  language: GameLanguage;
  onStatusChange: (status: GameSetupStatus) => void;
  signal?: AbortSignal;
  /** A fixed line by key, or a line with parameters such as the artist name. */
  voiceLineKey: StaticVoiceLineKey | VoiceInstruction;
  transcriptionContext: SetupTranscriptionContext;
};

export type SetupTranscriptionContext =
  | "player_count"
  | "decade"
  | "genre"
  | "artist"
  | "confirmation";

export type AskUntilValidOptions<T extends number | string> =
  AskAndTranscribeOptions & {
  parseAnswer: (transcript: string) => T | null;
};

export type ValidSetupAnswer<T extends number | string> = {
  transcript: string;
  value: T;
};
