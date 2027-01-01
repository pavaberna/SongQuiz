export type HungarianSongMode =
  | "hungarian_only"
  | "mixed"
  | "foreign_only";

export type Difficulty = "easy" | "medium" | "hard" | "mixed";

export type GameMode = "classic" | "artist";

export type GameSettings = {
  difficulty: Difficulty;
  gameMode: GameMode;
  hungarianSongMode: HungarianSongMode;
  manualSetup: boolean;
  playAnswerSoundEffects: boolean;
  playRules: boolean;
  songsPerPlayer: number;
};
