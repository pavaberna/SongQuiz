import type { GameLanguage } from "./language";
import type { Difficulty, GameMode, HungarianSongMode } from "./settings";

export type GenerateSongRequest = {
  mode: GameMode;
  artist?: string;
  decade: string;
  difficulty: Difficulty;
  genre: string;
  language: GameLanguage;
  players: number;
  hungarianSongMode: HungarianSongMode;
  songsPerPlayer: number;
};

export type GenerateSongResponse = {
  count: number;
  file: string;
};
