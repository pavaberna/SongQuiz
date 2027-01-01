import type { PopularityTierCounts } from "../services/songDiversityService";
import type { Difficulty } from "../types/song";

const CURATION_FOCUSES: Record<Difficulty, readonly string[]> = {
  easy: [
    "Only the biggest hits that nearly everybody can sing along to.",
    "The songs people request at every party and hear on the radio to this day.",
    "The defining hits of their time, by different artists.",
  ],
  medium: [
    "Well-known songs that are not the first obvious quiz choice.",
    "Second and third biggest hits of famous artists, and radio favourites.",
    "Solid hits that regular radio listeners recognise.",
  ],
  hard: [
    "Songs that reward real music fans.",
    "Cult favourites and overlooked singles by artists with a real following.",
    "Lesser-known songs of known artists, and smaller artists with loyal fans.",
  ],
  mixed: [
    "Balance radio hits, fan favourites, and overlooked tracks.",
    "Prefer recognizable songs that are not always the first obvious quiz choice.",
    "Mix commercial hits with credible local, alternative, and cult favourites.",
    "Explore different artists and scenes while preserving Hungarian cultural relevance.",
  ],
};

const SINGLE_TIER_RULES: Record<Exclude<Difficulty, "mixed">, string> = {
  easy: `
4. Difficulty: EASY. This overrides every other hint about how well known the songs should be.
   - Every song must be among the most played and best known songs of its own decade: an average Hungarian listener recognises it within a few seconds.
   - Do not include album tracks, cult favourites or songs known only to fans of the genre.
   - Set popularityTier to "mainstream" for every song.`,
  medium: `
4. Difficulty: MEDIUM. This overrides every other hint about how well known the songs should be.
   - Every song must be a real hit or a radio favourite that regular music listeners know, but not one of the biggest hits of its decade.
   - Do not include the most famous song of a superstar, and do not include rarities either.
   - Set popularityTier to "familiar" for every song.`,
  hard: `
4. Difficulty: HARD. This overrides every other hint about how well known the songs should be.
   - Every song must be lesser known: overlooked singles, cult favourites, or lesser-known songs of known artists.
   - Prefer songs that were released as a single or have their own music video. No intros, instrumentals, interludes or deep album tracks.
   - Do not include big radio hits or an artist's best known song.
   - A music fan in Hungary must still have a fair chance: the artist or the song has a real audience here. Never pick unknown curiosities.
   - Set popularityTier to "discovery" for every song.`,
};

const CHOICE_RULES: Record<Difficulty, string> = {
  easy: `
   - For every slot think of several huge hits first, then choose one of them, so that the games differ.`,
  medium: `
   - For every slot think of several fitting songs first, then choose one that is not the first that comes to mind.`,
  hard: `
   - For every slot think of several lesser-known songs first, then choose one that is not the first that comes to mind.`,
  mixed: `
   - For every slot think of several fitting songs first, then choose one that is well known but is not the first that comes to mind.
   - Do not return an artist's single most famous song by default: other hits of the same artist are just as good.`,
};

export function pickCurationFocus(difficulty: Difficulty): string {
  const focuses = CURATION_FOCUSES[difficulty];

  return focuses[Math.floor(Math.random() * focuses.length)];
}

export function buildChoiceRules(difficulty: Difficulty): string {
  return CHOICE_RULES[difficulty];
}

export function buildPopularityRules(
  difficulty: Difficulty,
  counts: PopularityTierCounts,
): string {
  if (difficulty !== "mixed") {
    return SINGLE_TIER_RULES[difficulty];
  }

  return `
4. Popularity diversity:
   - Include exactly ${counts.mainstream} mainstream songs: major hits with very high YouTube reach and broad recognition in Hungary.
   - Include exactly ${counts.familiar} familiar songs: established songs with meaningful reach that are recognizable but are not the most predictable chart leaders.
   - Include exactly ${counts.discovery} discovery songs: lower-view, cult, local, alternative, or overlooked songs that still have a real audience in Hungary.
   - A discovery song must never be an obscure regional hit that is unknown in Hungary.
   - Set popularityTier to "mainstream", "familiar", or "discovery" according to these definitions.
   - Do not sort the output by popularity, artist, title, or year. Mix all three tiers throughout the array.`;
}
