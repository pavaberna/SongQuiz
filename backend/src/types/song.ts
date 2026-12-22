import { GameLanguage } from "./language";

export type HungarianSongMode =
  | "hungarian_only"
  | "mixed"
  | "foreign_only";

export type SongPopularityTier =
  | "mainstream"
  | "familiar"
  | "discovery";

export type GenerateSongListParams = {
  players: number;
  decade: string;
  genre: string;
  language?: GameLanguage;
  hungarianSongMode: HungarianSongMode;
  songsPerPlayer: number;
};

export type GeneratedSong = {
  artist: string;
  title: string;
  year: number;
  genres: string[];
  popularityTier: SongPopularityTier;
  /** ISO country code of the main artist; missing in older lists. */
  originCountry?: string | null;
};

export type StoredSong = GeneratedSong & {
  youtubeId: string | null;
  duration: number | null;
  viewCount: number | null;
  /** Set when the YouTube lookup failed, so it is not tried again. */
  youtubeLookupFailed?: boolean;
};

export type SongListRefillSource = "knowledge" | "web_search";

export type GenerateSongListOptions = {
  /** Songs needed instead of players * songsPerPlayer, e.g. for a refill. */
  targetSongCount?: number;
  /** Let Gemini verify the songs with Google Search. */
  useWebSearch?: boolean;
};

export type CurrentSongListFile = {
  generatedAt: string;
  targetSongCount: number;
  generatedSongCount: number;
  request: GenerateSongListParams;
  songs: StoredSong[];
  /** Refill rounds already done for this list, by source. */
  refills?: Partial<Record<SongListRefillSource, number>>;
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
