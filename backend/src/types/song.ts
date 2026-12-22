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

/** classic: say artist and title. artist: one artist's songs, say the title only. */
export type GameMode = "classic" | "artist";

export type GenerateSongListParams = {
  /** Missing in lists saved before game modes existed: classic. */
  mode?: GameMode;
  /** Artist mode: the artist's canonical name (artistInterpretationService). */
  artist?: string;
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

export type SongListRefillSource = "knowledge" | "web_search" | "artist_catalog";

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
  /** Why the last Gemini refill failed, if it did (shown when the game cannot start). */
  geminiErrorCode?: AppErrorCode;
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
