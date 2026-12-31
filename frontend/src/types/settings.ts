export type HungarianSongMode =
  | "hungarian_only"
  | "mixed"
  | "foreign_only";

export type GameMode = "classic" | "artist";

export type GameSettings = {
  gameMode: GameMode;
  hungarianSongMode: HungarianSongMode;
  manualSetup: boolean;
  playAnswerSoundEffects: boolean;
  playRules: boolean;
  songsPerPlayer: number;
};
