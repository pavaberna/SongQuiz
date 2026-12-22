export type HungarianSongMode =
  | "hungarian_only"
  | "mixed"
  | "foreign_only";

/** classic: say artist and title. artist: one artist's songs, say the title only. */
export type GameMode = "classic" | "artist";

export type GameSettings = {
  gameMode: GameMode;
  hungarianSongMode: HungarianSongMode;
  manualSetup: boolean;
  playAnswerSoundEffects: boolean;
  playRules: boolean;
  songsPerPlayer: number;
};
