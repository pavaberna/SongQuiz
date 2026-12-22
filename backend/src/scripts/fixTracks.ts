/**
 * Cleans the Track table:
 * - maps every genre tag to the main genres in config/genres.ts (known aliases
 *   by rule, the rest classified once by Gemini). Tags that are not genres
 *   (misheard voice requests like "rapésput", "tiktok", names) are dropped,
 *   and the tracks that carried them get their genres from Gemini per song,
 * - fills originCountry (country of the main artist) with Gemini,
 * - fills missing view counts from the YouTube Data API,
 * - merges exact and loose duplicates (keeps the most viewed video),
 * - deletes tracks whose YouTube video no longer exists, and the ids given
 *   with --delete-ids=1,2,3 (picked by hand from the report).
 *
 * Default is a dry run: nothing is written to the database, a Markdown report
 * goes to runtime/reports/. Gemini and YouTube results are cached in
 * runtime/reports/track-fix-cache.json, so the --apply run does exactly what
 * the dry-run report showed. Delete the cache to classify again.
 *
 * Local:      npx ts-node --transpile-only src/scripts/fixTracks.ts [--delete-ids=1,2] [--apply]
 * Production: docker compose -f docker-compose.prod.yml exec backend node dist/scripts/fixTracks.js [--delete-ids=1,2] [--apply]
 */
import "dotenv/config";

import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

import { google } from "googleapis";

import {
  GENRE_ALIASES,
  getGenreKey,
  MAIN_GENRES,
  type MainGenre,
} from "../config/genres";
import {
  MAX_PLAYABLE_DURATION_SECONDS,
  MIN_PLAYABLE_DURATION_SECONDS,
} from "../config/songRules";
import { prisma } from "../lib/prisma";
import {
  GEMINI_LIGHT_FALLBACK_MODEL,
  generateTextWithFallback,
} from "../services/geminiClient";
import {
  type AuditTrack,
  getExactKey,
  getLooseKey,
  groupBy,
  toAuditTrack,
} from "../utils/trackIdentity";

const APPLY = process.argv.includes("--apply");
const MANUAL_DELETE_IDS = new Set(
  (process.argv.find((arg) => arg.startsWith("--delete-ids="))?.split("=")[1] ?? "")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isInteger(id) && id > 0),
);
const MAX_GENRES_PER_TRACK = 3;
const GEMINI_BATCH_SIZE = 120;
const YOUTUBE_BATCH_SIZE = 50;
const LOW_VIEW_COUNT = 10_000;

const reportDir = path.join(process.cwd(), "runtime", "reports");
const cachePath = path.join(reportDir, "track-fix-cache.json");

type TagClassification = { isGenre: boolean; mainGenres: MainGenre[] };

type FixCache = {
  /** Genre key -> classification, for tags not covered by GENRE_ALIASES. */
  genreMap: Record<string, TagClassification>;
  /** Exact artist string -> ISO country code, or null if unknown. */
  countries: Record<string, string | null>;
  /** Track id -> main genres, for tracks left without any genre. */
  trackGenres: Record<string, MainGenre[]>;
  /** YouTube id -> view count, for tracks that had none. */
  viewCounts: Record<string, number | null>;
};

type PlannedTrack = {
  track: AuditTrack;
  genres: MainGenre[];
  originCountry: string | null;
  viewCount: number | null;
};

type DeletionPlan = { track: AuditTrack; reason: string };

type DuplicatePlan = {
  keep: PlannedTrack;
  remove: PlannedTrack[];
};

async function readCache(): Promise<FixCache> {
  const emptyCache: FixCache = {
    genreMap: {},
    countries: {},
    trackGenres: {},
    viewCounts: {},
  };

  try {
    const cache = {
      ...emptyCache,
      ...(JSON.parse(await readFile(cachePath, "utf-8")) as Partial<FixCache>),
    };

    // Older cache format stored plain arrays; classify those tags again.
    for (const [key, value] of Object.entries(cache.genreMap)) {
      if (Array.isArray(value)) {
        delete cache.genreMap[key];
      }
    }

    return cache;
  } catch {
    return emptyCache;
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }

  return chunks;
}

function parseJsonArray(text: string | undefined): unknown[] {
  const parsed = JSON.parse(
    (text ?? "")
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, ""),
  );

  if (!Array.isArray(parsed)) {
    throw new Error("Gemini did not return a JSON array.");
  }

  return parsed;
}

function toMainGenres(value: unknown): MainGenre[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((genre): genre is MainGenre =>
    (MAIN_GENRES as readonly string[]).includes(genre),
  );
}

const mainGenresSchema = {
  type: "array",
  items: { type: "string", enum: [...MAIN_GENRES] },
};

async function classifyUnknownGenres(
  unknownGenres: { genre: string; examples: string[] }[],
): Promise<Record<string, TagClassification>> {
  const result: Record<string, TagClassification> = {};

  for (const batch of chunk(unknownGenres, GEMINI_BATCH_SIZE)) {
    const prompt = `
You clean up genre tags in a music quiz database. Map every tag to 0-2 of these main genres:
${MAIN_GENRES.join(", ")}

Rules:
- Use the closest main genre(s) a listener would search for on Spotify or YouTube.
- "dance" means the house/club side (house, eurodance, EDM); "electronic" means the techno side (techno, trance, ambient).
- Set "isGenre" to false for anything that is not a real music genre: a person or artist ("bongor zenéi"), a film or character ("batman"), a platform or playlist ("tiktok"), a topic ("satire"), or a misheard spoken request from the voice game that names several genres at once ("rapésput" = "rap és pop"). For these return "mainGenres": []. Their songs will be classified one by one instead, so never guess a genre for every song from such a tag.
- Each tag comes with example songs that carry it, to help you decide.

Tags:
${JSON.stringify(batch, null, 1)}

Return a JSON array with one item per tag: {"genre": "<tag exactly as given>", "isGenre": true or false, "mainGenres": [...]}.`;

    const response = await generateTextWithFallback({
      contents: prompt,
      fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              genre: { type: "string" },
              isGenre: { type: "boolean" },
              mainGenres: mainGenresSchema,
            },
            required: ["genre", "isGenre", "mainGenres"],
          },
        },
      },
    });

    for (const item of parseJsonArray(response.text)) {
      const entry = item as {
        genre?: unknown;
        isGenre?: unknown;
        mainGenres?: unknown;
      };

      if (typeof entry.genre === "string") {
        const isGenre = entry.isGenre !== false;
        result[getGenreKey(entry.genre)] = {
          isGenre,
          mainGenres: isGenre ? toMainGenres(entry.mainGenres) : [],
        };
      }
    }
  }

  return result;
}

async function classifyCountries(
  artists: { artist: string; songs: string[]; hungarianHint: boolean }[],
): Promise<Record<string, string | null>> {
  const result: Record<string, string | null> = {};

  for (const batch of chunk(artists, GEMINI_BATCH_SIZE)) {
    const prompt = `
For each music artist below, give the ISO 3166-1 alpha-2 country code of the main (first credited) artist's origin, e.g. "HU", "US", "GB", "KR", "SE".
- Use the artist's home country, not where the song charted.
- "hungarianHint": true means the song was tagged as Hungarian music; still verify.
- If you are not sure, return null.

Artists:
${JSON.stringify(batch, null, 1)}

Return a JSON array with one item per artist: {"artist": "<artist exactly as given>", "country": "XX" or null}.`;

    const response = await generateTextWithFallback({
      contents: prompt,
      fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              artist: { type: "string" },
              country: { type: ["string", "null"] },
            },
            required: ["artist", "country"],
          },
        },
      },
    });

    for (const item of parseJsonArray(response.text)) {
      const entry = item as { artist?: unknown; country?: unknown };

      if (typeof entry.artist === "string") {
        result[entry.artist] =
          typeof entry.country === "string" && /^[A-Z]{2}$/.test(entry.country)
            ? entry.country
            : null;
      }
    }
  }

  return result;
}

async function classifyTrackGenres(
  tracks: { track: AuditTrack; validTags: string[] }[],
): Promise<Record<string, MainGenre[]>> {
  const result: Record<string, MainGenre[]> = {};

  for (const batch of chunk(tracks, GEMINI_BATCH_SIZE)) {
    const prompt = `
Give 1-${MAX_GENRES_PER_TRACK} main genres for each song, only from: ${MAIN_GENRES.join(", ")}.
"dance" = house/club side, "electronic" = techno side.
Use what you know about the song and artist. "tags" are the song's remaining old genre tags: a hint only, they can be partly wrong.

Songs:
${JSON.stringify(
  batch.map(({ track, validTags }) => ({
    id: track.id,
    artist: track.artist,
    title: track.title,
    year: track.year,
    tags: validTags,
  })),
  null,
  1,
)}

Return a JSON array: {"id": <id>, "mainGenres": [...]}.`;

    const response = await generateTextWithFallback({
      contents: prompt,
      fallbackModel: GEMINI_LIGHT_FALLBACK_MODEL,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "array",
          items: {
            type: "object",
            properties: { id: { type: "integer" }, mainGenres: mainGenresSchema },
            required: ["id", "mainGenres"],
          },
        },
      },
    });

    for (const item of parseJsonArray(response.text)) {
      const entry = item as { id?: unknown; mainGenres?: unknown };

      if (typeof entry.id === "number") {
        result[String(entry.id)] = toMainGenres(entry.mainGenres).slice(
          0,
          MAX_GENRES_PER_TRACK,
        );
      }
    }
  }

  return result;
}

async function fetchViewCounts(
  youtubeIds: string[],
): Promise<Record<string, number | null>> {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY is missing.");
  }

  const youtube = google.youtube({ version: "v3", auth: apiKey });
  const result: Record<string, number | null> = {};

  for (const batch of chunk(youtubeIds, YOUTUBE_BATCH_SIZE)) {
    const response = await youtube.videos.list({
      part: ["statistics"],
      id: batch,
      maxResults: YOUTUBE_BATCH_SIZE,
    });

    for (const id of batch) {
      result[id] = null;
    }

    for (const video of response.data.items ?? []) {
      const viewCount = video.statistics?.viewCount;

      if (video.id && viewCount) {
        result[video.id] = Number(viewCount);
      }
    }
  }

  return result;
}

function isJunkTag(
  genre: string,
  genreMap: Record<string, TagClassification>,
): boolean {
  const key = getGenreKey(genre);

  return GENRE_ALIASES[key] === undefined && genreMap[key]?.isGenre === false;
}

/** Main genres for one track, most supported first, at most three. */
function mapTrackGenres(
  track: AuditTrack,
  genreMap: Record<string, TagClassification>,
): MainGenre[] {
  const scores = new Map<MainGenre, number>();

  for (const rawGenre of track.genres) {
    const key = getGenreKey(rawGenre);
    const mainGenres = GENRE_ALIASES[key] ?? genreMap[key]?.mainGenres ?? [];

    for (const genre of mainGenres) {
      scores.set(genre, (scores.get(genre) ?? 0) + 1);
    }
  }

  return [...scores.entries()]
    .sort((first, second) => second[1] - first[1])
    .map(([genre]) => genre)
    .slice(0, MAX_GENRES_PER_TRACK);
}

function isPlayable(track: AuditTrack): boolean {
  return (
    track.duration >= MIN_PLAYABLE_DURATION_SECONDS &&
    track.duration <= MAX_PLAYABLE_DURATION_SECONDS
  );
}

/** Keeps the most viewed playable video; merges genres into it. */
function planDuplicates(
  plannedTracks: Map<number, PlannedTrack>,
  tracks: AuditTrack[],
): DuplicatePlan[] {
  const groups = [...groupBy(tracks, getExactKey), ...groupBy(tracks, getLooseKey)];
  const handledIds = new Set<number>();
  const plans: DuplicatePlan[] = [];

  for (const group of groups) {
    const members = group.tracks
      .filter((track) => !handledIds.has(track.id))
      .map((track) => plannedTracks.get(track.id))
      .filter((track): track is PlannedTrack => track !== undefined);

    if (members.length < 2) {
      continue;
    }

    const [keep, ...remove] = [...members].sort(
      (first, second) =>
        Number(isPlayable(second.track)) - Number(isPlayable(first.track)) ||
        (second.viewCount ?? -1) - (first.viewCount ?? -1) ||
        first.track.id - second.track.id,
    );

    keep.genres = [
      ...new Set([keep, ...remove].flatMap((track) => track.genres)),
    ].slice(0, MAX_GENRES_PER_TRACK);
    keep.originCountry =
      keep.originCountry ??
      remove.find((track) => track.originCountry)?.originCountry ??
      null;

    for (const track of members) {
      handledIds.add(track.track.id);
    }

    plans.push({ keep, remove });
  }

  return plans;
}

function formatTrack(track: AuditTrack): string {
  return `#${track.id} ${track.artist} - ${track.title} (${track.year})`;
}

function buildReport(data: {
  generatedAt: string;
  tracks: AuditTrack[];
  plannedTracks: Map<number, PlannedTrack>;
  genreMapRows: { genre: string; count: number; mainGenres: MainGenre[]; source: string }[];
  duplicatePlans: DuplicatePlan[];
  deletions: DeletionPlan[];
  filledViewCounts: number;
}): string {
  const lines: string[] = [];
  const planned = [...data.plannedTracks.values()];
  const removedIds = new Set([
    ...data.duplicatePlans.flatMap((plan) => plan.remove.map((track) => track.track.id)),
    ...data.deletions.map((deletion) => deletion.track.id),
  ]);
  const remaining = planned.filter((track) => !removedIds.has(track.track.id));
  const count = <T,>(items: T[], getKey: (item: T) => string) => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(getKey(item), (counts.get(getKey(item)) ?? 0) + 1);
    }
    return [...counts.entries()].sort((first, second) => second[1] - first[1]);
  };

  lines.push(`# Track javítás ${APPLY ? "(ÉLES FUTÁS)" : "(próbafuttatás, semmi nem változott)"}`, "");
  lines.push(`Készült: ${data.generatedAt}`, "");
  lines.push(`## Összesítő`, "");
  lines.push(`- Dalok most: ${data.tracks.length}, javítás után: ${remaining.length}`);
  lines.push(`- Törlendő duplikáció: ${removedIds.size - data.deletions.length}`);
  lines.push(`- Egyéb törlés: ${data.deletions.length}`);
  lines.push(`- Pótolt megtekintésszám: ${data.filledViewCounts}`);
  lines.push(
    `- Műfaj nélkül maradó dal: ${remaining.filter((track) => track.genres.length === 0).length}`,
  );
  lines.push(
    `- Ország nélkül maradó dal: ${remaining.filter((track) => !track.originCountry).length}`,
  );
  lines.push("");

  lines.push(`## Műfajok javítás után`, "");
  for (const [genre, genreCount] of count(
    remaining.flatMap((track) => track.genres),
    (genre) => genre,
  )) {
    lines.push(`- ${genre}: ${genreCount}`);
  }
  lines.push("");

  lines.push(`## Országok javítás után`, "");
  for (const [country, countryCount] of count(remaining, (track) => track.originCountry ?? "ismeretlen")) {
    lines.push(`- ${country}: ${countryCount}`);
  }
  lines.push("");

  lines.push(`## Törlés`, "");
  for (const deletion of data.deletions) {
    lines.push(`- ${formatTrack(deletion.track)}, yt:${deletion.track.youtubeId}: ${deletion.reason}`);
  }
  lines.push("");

  lines.push(`## Duplikációk`, "");
  for (const plan of data.duplicatePlans) {
    lines.push(
      `- Marad: ${formatTrack(plan.keep.track)} [${plan.keep.genres.join(", ")}], ${plan.keep.viewCount ?? "?"} megtekintés`,
    );
    for (const track of plan.remove) {
      lines.push(`  - Törlés: ${formatTrack(track.track)}, ${track.viewCount ?? "?"} megtekintés, yt:${track.track.youtubeId}`);
    }
  }
  lines.push("");

  lines.push(`## Műfaj-leképezés (régi címke -> fő műfaj)`, "");
  lines.push("Forrás: szabály (config/genres.ts) vagy Gemini. Az üres jelentése: a címke törlődik.", "");
  for (const row of data.genreMapRows) {
    lines.push(
      `- "${row.genre}" (${row.count}) -> ${row.mainGenres.length > 0 ? row.mainGenres.join(", ") : "(törlődik)"} [${row.source}]`,
    );
  }
  lines.push("");

  const lowViews = remaining.filter(
    (track) => track.viewCount !== null && track.viewCount < LOW_VIEW_COUNT,
  );
  lines.push(`## Átnézendő: kevés megtekintés (${lowViews.length})`, "");
  lines.push("Ezekhez a script nem nyúl. Lehet rossz videó; döntsd el, mi legyen velük.", "");
  for (const track of lowViews) {
    lines.push(`- ${formatTrack(track.track)}: ${track.viewCount} megtekintés, yt:${track.track.youtubeId}`);
  }
  lines.push("");

  lines.push(`## Dalonkénti változások`, "");
  for (const track of planned) {
    const removed = removedIds.has(track.track.id) ? " **TÖRLŐDIK**" : "";
    lines.push(
      `- ${formatTrack(track.track)}${removed}: [${track.track.genres.join(", ")}] -> [${track.genres.join(", ")}], ország: ${track.originCountry ?? "?"}${track.track.viewCount === null ? `, megtekintés: ${track.viewCount ?? "?"}` : ""}`,
    );
  }
  lines.push("");

  return lines.join("\n");
}

async function main(): Promise<void> {
  const generatedAt = new Date().toISOString();
  const tracks = (await prisma.track.findMany({ orderBy: { id: "asc" } })).map(
    toAuditTrack,
  );
  const cache = await readCache();
  await mkdir(reportDir, { recursive: true });

  // 1. Genre tags not covered by the alias rules: classify once with Gemini.
  const tagCounts = new Map<string, { genre: string; count: number; examples: string[] }>();
  for (const track of tracks) {
    for (const genre of new Set(track.genres)) {
      const key = getGenreKey(genre);
      const entry = tagCounts.get(key) ?? { genre, count: 0, examples: [] };
      entry.count++;
      if (entry.examples.length < 3) {
        entry.examples.push(`${track.artist} - ${track.title}`);
      }
      tagCounts.set(key, entry);
    }
  }
  const unknownTags = [...tagCounts.entries()].filter(
    ([key]) => GENRE_ALIASES[key] === undefined && cache.genreMap[key] === undefined,
  );
  if (unknownTags.length > 0) {
    console.log(`Classifying ${unknownTags.length} unknown genre tags with Gemini...`);
    Object.assign(
      cache.genreMap,
      await classifyUnknownGenres(
        unknownTags.map(([, entry]) => ({ genre: entry.genre, examples: entry.examples })),
      ),
    );
  }

  // 2. Map every track. Tracks that carried a non-genre tag, or ended up with
  // no genre, are classified per song by Gemini instead.
  const plannedTracks = new Map<number, PlannedTrack>();
  const songLevelTrackIds = new Set<number>();
  for (const track of tracks) {
    const genres = mapTrackGenres(track, cache.genreMap);
    plannedTracks.set(track.id, {
      track,
      genres,
      originCountry: track.originCountry,
      viewCount: track.viewCount,
    });
    if (
      genres.length === 0 ||
      track.genres.some((genre) => isJunkTag(genre, cache.genreMap))
    ) {
      songLevelTrackIds.add(track.id);
    }
  }
  const tracksToClassify = tracks
    .filter((track) => songLevelTrackIds.has(track.id) && !cache.trackGenres[track.id])
    .map((track) => ({
      track,
      validTags: track.genres.filter((genre) => !isJunkTag(genre, cache.genreMap)),
    }));
  if (tracksToClassify.length > 0) {
    console.log(`Classifying ${tracksToClassify.length} tracks one by one with Gemini...`);
    Object.assign(cache.trackGenres, await classifyTrackGenres(tracksToClassify));
  }
  for (const trackId of songLevelTrackIds) {
    const planned = plannedTracks.get(trackId);
    const songGenres = cache.trackGenres[trackId];
    if (planned && songGenres && songGenres.length > 0) {
      planned.genres = songGenres;
    }
  }

  // 3. Country of the main artist.
  const artistsToClassify = new Map<string, { artist: string; songs: string[]; hungarianHint: boolean }>();
  for (const track of tracks) {
    if (track.originCountry || cache.countries[track.artist] !== undefined) {
      continue;
    }
    const entry = artistsToClassify.get(track.artist) ?? {
      artist: track.artist,
      songs: [],
      hungarianHint: false,
    };
    if (entry.songs.length < 2) {
      entry.songs.push(track.title);
    }
    entry.hungarianHint ||= track.genres.some((genre) =>
      /hungarian|magyar|mulat|nota|nóta|cigany|cigány/i.test(genre),
    );
    artistsToClassify.set(track.artist, entry);
  }
  if (artistsToClassify.size > 0) {
    console.log(`Classifying ${artistsToClassify.size} artists' countries with Gemini...`);
    Object.assign(cache.countries, await classifyCountries([...artistsToClassify.values()]));
  }
  for (const planned of plannedTracks.values()) {
    planned.originCountry =
      planned.originCountry ?? cache.countries[planned.track.artist] ?? null;
  }

  // 4. Missing view counts from YouTube.
  const missingViewIds = tracks
    .filter((track) => track.viewCount === null && cache.viewCounts[track.youtubeId] === undefined)
    .map((track) => track.youtubeId);
  if (missingViewIds.length > 0) {
    console.log(`Fetching ${missingViewIds.length} view counts from YouTube...`);
    Object.assign(cache.viewCounts, await fetchViewCounts(missingViewIds));
  }
  let filledViewCounts = 0;
  for (const planned of plannedTracks.values()) {
    if (planned.viewCount === null) {
      planned.viewCount = cache.viewCounts[planned.track.youtubeId] ?? null;
      if (planned.viewCount !== null) {
        filledViewCounts++;
      }
    }
  }

  await writeFile(cachePath, JSON.stringify(cache, null, 2), "utf-8");

  // 5. Deletions: videos YouTube no longer knows, and ids picked by hand.
  const deletions: DeletionPlan[] = [];
  for (const track of tracks) {
    if (MANUAL_DELETE_IDS.has(track.id)) {
      deletions.push({ track, reason: "kézzel kiválasztva (--delete-ids)" });
    } else if (
      track.viewCount === null &&
      cache.viewCounts[track.youtubeId] === null
    ) {
      deletions.push({ track, reason: "a YouTube már nem ismeri a videót" });
    }
  }
  const unknownManualIds = [...MANUAL_DELETE_IDS].filter(
    (id) => !tracks.some((track) => track.id === id),
  );
  if (unknownManualIds.length > 0) {
    console.warn(`Ignoring unknown --delete-ids: ${unknownManualIds.join(", ")}`);
  }
  const deletedIds = new Set(deletions.map((deletion) => deletion.track.id));

  // 6. Duplicates among the tracks that stay.
  const duplicatePlans = planDuplicates(
    plannedTracks,
    tracks.filter((track) => !deletedIds.has(track.id)),
  );

  const genreMapRows = [...tagCounts.entries()]
    .map(([key, entry]) => ({
      genre: entry.genre,
      count: entry.count,
      mainGenres: GENRE_ALIASES[key] ?? cache.genreMap[key]?.mainGenres ?? [],
      source: GENRE_ALIASES[key]
        ? "szabály"
        : cache.genreMap[key]?.isGenre === false
          ? "Gemini: nem műfaj, a dalai egyenként besorolva"
          : "Gemini",
    }))
    .sort((first, second) => second.count - first.count);

  const fileStamp = generatedAt.replace(/[:.]/g, "-");
  const reportPath = path.join(
    reportDir,
    `track-fix-${APPLY ? "apply" : "dry-run"}-${fileStamp}.md`,
  );
  await writeFile(
    reportPath,
    buildReport({
      generatedAt,
      tracks,
      plannedTracks,
      genreMapRows,
      duplicatePlans,
      deletions,
      filledViewCounts,
    }),
    "utf-8",
  );

  const duplicateIds = duplicatePlans.flatMap((plan) => plan.remove.map((track) => track.track.id));
  const removeIds = [...duplicateIds, ...deletedIds];
  console.log(`Tracks: ${tracks.length}, duplicates to remove: ${duplicateIds.length}, other deletions: ${deletedIds.size}, view counts filled: ${filledViewCounts}`);
  console.log(`Report: ${reportPath}`);

  if (!APPLY) {
    console.log("Dry run: the database was not changed. Run with --apply to write the changes.");
    return;
  }

  // 7. Write: updates first, then deletes, in one transaction.
  const updates = [...plannedTracks.values()]
    .filter((planned) => !removeIds.includes(planned.track.id))
    .map((planned) =>
      prisma.track.update({
        where: { id: planned.track.id },
        data: {
          genres: planned.genres,
          originCountry: planned.originCountry,
          ...(planned.viewCount !== null ? { viewCount: BigInt(planned.viewCount) } : {}),
        },
      }),
    );
  await prisma.$transaction([
    ...updates,
    prisma.track.deleteMany({ where: { id: { in: removeIds } } }),
  ]);
  console.log(`Applied: ${updates.length} tracks updated, ${removeIds.length} deleted.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
