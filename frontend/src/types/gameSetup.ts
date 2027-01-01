import type { GameLanguage } from "./language";
import type { GameCommand } from "./gameCommand";
import type { GameSettings } from "./settings";
import type { StaticVoiceLineKey, VoiceInstruction } from "./voice";

export type GameSetupStatus =
  | "idle"
  | "checking_microphone"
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
  | "first_round";

export type ManualSetupValues = {
  decade: string;
  genre: string;
  players: number;
  artist?: string;
};

export type GameSetupProps = {
  errorMessage: string | null;
  initialManualPlayers: number | null;
  isPaused: boolean;
  isReconnecting: boolean;
  unheardQuestion: SetupQuestion | null;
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
  artist: string | null;
  settings: GameSettings;
};

export type SetupQuestion = StaticVoiceLineKey | VoiceInstruction;

export type AskAndTranscribeOptions = {
  language: GameLanguage;
  onQuestionUnheard: (question: SetupQuestion | null) => void;
  onStatusChange: (status: GameSetupStatus) => void;
  signal?: AbortSignal;
  voiceLineKey: SetupQuestion;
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
