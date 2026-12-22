/** Year range of a music period: "1990s" is 1990-1999, "1995" is 1995, "mixed" is open. */
export function getYearRange(musicPeriod: string): {
  minimumYear?: number;
  maximumYear?: number;
} {
  if (musicPeriod === "mixed") {
    return {};
  }

  if (musicPeriod.endsWith("s")) {
    const decadeStart = Number(musicPeriod.slice(0, -1));

    if (Number.isInteger(decadeStart)) {
      return {
        minimumYear: decadeStart,
        maximumYear: decadeStart + 9,
      };
    }
  }

  const exactYear = Number(musicPeriod);

  if (Number.isInteger(exactYear)) {
    return {
      minimumYear: exactYear,
      maximumYear: exactYear,
    };
  }

  return {};
}

export function isYearInMusicPeriod(year: number, musicPeriod: string): boolean {
  const { minimumYear, maximumYear } = getYearRange(musicPeriod);

  return (
    (minimumYear === undefined || year >= minimumYear) &&
    (maximumYear === undefined || year <= maximumYear)
  );
}
