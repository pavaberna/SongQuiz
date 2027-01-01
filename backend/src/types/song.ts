import { GameLanguage } from "./language";
import type { AppErrorCode } from "../utils/appError";

export type HungarianSongMode =
  | "hungarian_only"
  | "mixed"
  | "foreign_only";

export type SongPopularityTier =
  | "mainstream"
  | "familiar"
  | "discovery";

export type Difficulty = "easy" | "medium" | "hard" | "mixed";

export type GameMode = "classic" | "artist";

export type GenerateSongListParams = {
  mode?: GameMode;
  artist?: string;
  players: number;
  decade: string;
  genre: string;
  language?: GameLanguage;
  hungarianSongMode: HungarianSongMode;
  difficulty?: Difficulty;
  songsPerPlayer: number;
};

export type GeneratedSong = {
  artist: string;
  title: string;
  year: number;
  genres: string[];
  popularityTier: SongPopularityTier;
  originCountry?: string | null;
};

export type StoredSong = GeneratedSong & {
  youtubeId: string | null;
  duration: number | null;
  viewCount: number | null;
  youtubeLookupFailed?: boolean;
  requestedTitle?: string;
};

export type SongListRefillSource = "knowledge" | "web_search" | "artist_catalog";

export type GenerateSongListOptions = {
  targetSongCount?: number;
  useWebSearch?: boolean;
};

export type CurrentSongListFile = {
  generatedAt: string;
  targetSongCount: number;
  generatedSongCount: number;
  request: GenerateSongListParams;
  songs: StoredSong[];
  refills?: Partial<Record<SongListRefillSource, number>>;
  geminiErrorCode?: AppErrorCode;
  startsNewArtistCycle?: boolean;
};

export type PlayedSongHistoryEntry = {
  artist: string;
  title: string;
  youtubeId: string | null;
  playedAt: string;
};

export type SongHistoryFile = {
  updatedAt: string;
  songs: PlayedSongHistoryEntry[];
};
