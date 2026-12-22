import type { GameLanguage } from "./language";
import type { GameMode, HungarianSongMode } from "./settings";

export type GenerateSongRequest = {
  mode: GameMode;
  /** Artist mode: the artist's real name from interpretArtist. */
  artist?: string;
  decade: string;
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
