import type { MainGenre } from "../config/genres";
import { getYearRange } from "../utils/musicPeriod";
import { shuffleSongs } from "./songDiversityService";

const MIXED_PERIOD_WEIGHTS: [firstYear: number, weight: number][] = [
  [1960, 1],
  [1970, 2],
  [1980, 4],
  [1990, 5],
  [2000, 5],
  [2010, 5],
  [2020, 3],
];

const GENRE_POOL: MainGenre[] = [
  "pop",
  "rock",
  "hip-hop",
  "dance",
  "electronic",
  "r&b",
  "indie",
  "disco",
  "metal",
  "punk",
  "latin",
  "funk",
  "reggae",
  "folk",
];

const GENRE_MIX_SIZE = 6;

export function pickTargetYears(
  musicPeriod: string,
  count: number,
  currentYear = new Date().getFullYear(),
): number[] {
  const { maximumYear, minimumYear } = getYearRange(musicPeriod);

  if (minimumYear !== undefined && minimumYear === maximumYear) {
    return [];
  }

  const years: number[] = [];

  while (years.length < count) {
    const firstYear = minimumYear ?? pickMixedPeriod();
    const lastYear = Math.min(maximumYear ?? firstYear + 9, currentYear);

    years.push(
      firstYear + Math.floor(Math.random() * (lastYear - firstYear + 1)),
    );
  }

  return years;
}

export function pickGenreMix(): MainGenre[] {
  return shuffleSongs(GENRE_POOL).slice(0, GENRE_MIX_SIZE);
}

function pickMixedPeriod(): number {
  const totalWeight = MIXED_PERIOD_WEIGHTS.reduce(
    (total, [, weight]) => total + weight,
    0,
  );
  let position = Math.random() * totalWeight;

  for (const [firstYear, weight] of MIXED_PERIOD_WEIGHTS) {
    position -= weight;

    if (position < 0) {
      return firstYear;
    }
  }

  return 2000;
}
