import type { Difficulty, SongPopularityTier } from "../types/song";

export const DIFFICULTIES: readonly Difficulty[] = [
  "easy",
  "medium",
  "hard",
  "mixed",
];

const TIER_ORDER: Record<
  Exclude<Difficulty, "mixed">,
  readonly SongPopularityTier[]
> = {
  easy: ["mainstream", "familiar", "discovery"],
  medium: ["familiar", "mainstream", "discovery"],
  hard: ["discovery", "familiar", "mainstream"],
};

const OPPOSITE_TIER: Partial<Record<Difficulty, SongPopularityTier>> = {
  easy: "discovery",
  hard: "mainstream",
};

type SongWithTier = { popularityTier: SongPopularityTier };

export function parseDifficulty(value: unknown): Difficulty | null {
  if (value === undefined) {
    return "mixed";
  }

  return DIFFICULTIES.find((difficulty) => difficulty === value) ?? null;
}

export function orderByDifficulty<T extends SongWithTier>(
  songs: T[],
  difficulty: Difficulty = "mixed",
): T[] {
  return difficulty === "mixed"
    ? songs
    : TIER_ORDER[difficulty].flatMap((tier) =>
        songs.filter((song) => song.popularityTier === tier),
      );
}

export function withoutOppositeTier<T extends SongWithTier>(
  songs: T[],
  difficulty: Difficulty = "mixed",
): T[] {
  const oppositeTier = OPPOSITE_TIER[difficulty];

  return songs.filter((song) => song.popularityTier !== oppositeTier);
}
