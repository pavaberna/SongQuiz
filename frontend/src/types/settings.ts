export type HungarianSongMode =
  | "hungarian_only"
  | "mixed"
  | "foreign_only";

export type GameSettings = {
  hungarianSongMode: HungarianSongMode;
  manualSetup: boolean;
  playAnswerSoundEffects: boolean;
  playRules: boolean;
  songsPerPlayer: number;
};
