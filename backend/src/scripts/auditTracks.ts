/**
 * Read-only audit of the Track table. Writes a Markdown report (for reading)
 * and a JSON report (full data, input for a later fix script) to
 * runtime/reports/. Changes nothing in the database.
 *
 * Local:      npx ts-node --transpile-only src/scripts/auditTracks.ts
 * Production: docker compose -f docker-compose.prod.yml exec backend node dist/scripts/auditTracks.js
 */
import "dotenv/config";

import { mkdir, writeFile } from "fs/promises";
import path from "path";

import {
  MAX_PLAYABLE_DURATION_SECONDS,
  MIN_PLAYABLE_DURATION_SECONDS,
} from "../config/songRules";
import { prisma } from "../lib/prisma";
import {
  type AuditTrack,
  type DuplicateGroup,
  getExactKey,
  getLooseKey,
  getMainArtist,
  getWords,
  groupBy,
  normalizeText,
  toAuditTrack,
} from "../utils/trackIdentity";

const LOW_VIEW_COUNT = 10_000;
const MIN_VALID_YEAR = 1900;
const CURRENT_YEAR = new Date().getFullYear();

// Words that usually mean the video is not the original studio recording.
const versionWords = [
  "cover",
  "karaoke",
  "live",
  "remix",
  "acoustic",
  "instrumental",
  "nightcore",
  "slowed",
  "sped",
  "reaction",
  "tutorial",
  "extended",
  "version",
  "demo",
  "medley",
];

// YouTube title leftovers that should not be part of a song title.
const youtubeLeftoverWords = [
  "official",
  "video",
  "videoclip",
  "lyrics",
  "lyric",
  "audio",
  "hd",
  "hq",
  "4k",
  "clip",
  "music",
  "visualizer",
  "remastered",
  "remaster",
];

type SuspiciousTrack = {
  track: AuditTrack;
  reasons: string[];
};

type GenreCount = { genre: string; count: number };

type GenreVariantGroup = { key: string; variants: GenreCount[] };

function findSuspiciousTracks(tracks: AuditTrack[]): SuspiciousTrack[] {
  const suspiciousTracks: SuspiciousTrack[] = [];

  for (const track of tracks) {
    const reasons: string[] = [];
    const titleWords = getWords(track.title);
    const artistWords = getWords(track.artist);

    const versionHits = versionWords.filter(
      (word) => titleWords.includes(word) || artistWords.includes(word),
    );
    if (versionHits.length > 0) {
      reasons.push(`version word: ${versionHits.join(", ")}`);
    }

    const leftoverHits = youtubeLeftoverWords.filter((word) =>
      titleWords.includes(word),
    );
    if (leftoverHits.length > 0) {
      reasons.push(`YouTube leftover in title: ${leftoverHits.join(", ")}`);
    }

    if (track.title.includes(" - ") || track.artist.includes(" - ")) {
      reasons.push('" - " in artist or title (maybe "Artist - Title" from YouTube)');
    }

    const mainArtist = getMainArtist(track.artist);
    if (
      mainArtist.length > 2 &&
      normalizeText(track.title).includes(mainArtist)
    ) {
      reasons.push("title contains the artist name");
    }

    if (normalizeText(track.artist) === normalizeText(track.title)) {
      reasons.push("artist equals title");
    }

    if (track.year < MIN_VALID_YEAR || track.year > CURRENT_YEAR) {
      reasons.push(`invalid year: ${track.year}`);
    }

    if (
      track.duration < MIN_PLAYABLE_DURATION_SECONDS ||
      track.duration > MAX_PLAYABLE_DURATION_SECONDS
    ) {
      reasons.push(`duration outside playable range: ${track.duration}s`);
    }

    if (track.viewCount === null) {
      reasons.push("no view count");
    } else if (track.viewCount < LOW_VIEW_COUNT) {
      reasons.push(`low view count: ${track.viewCount}`);
    }

    if (track.genres.length === 0) {
      reasons.push("no genres");
    }

    if (reasons.length > 0) {
      suspiciousTracks.push({ track, reasons });
    }
  }

  return suspiciousTracks;
}

function countGenres(tracks: AuditTrack[]): GenreCount[] {
  const counts = new Map<string, number>();

  for (const track of tracks) {
    for (const genre of new Set(track.genres.map((g) => g.trim()))) {
      counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([genre, count]) => ({ genre, count }))
    .sort((first, second) => second.count - first.count);
}

/** Spellings of the same genre: "Hip-Hop", "hip hop", "hiphop". */
function findGenreVariants(genreCounts: GenreCount[]): GenreVariantGroup[] {
  const groups = new Map<string, GenreCount[]>();

  for (const genreCount of genreCounts) {
    const key = normalizeText(genreCount.genre).replaceAll(" ", "");
    groups.set(key, [...(groups.get(key) ?? []), genreCount]);
  }

  return [...groups.entries()]
    .filter(([, variants]) => variants.length > 1)
    .map(([key, variants]) => ({ key, variants }));
}

function countBy<T>(items: T[], getKey: (item: T) => string): [string, number][] {
  const counts = new Map<string, number>();

  for (const item of items) {
    const key = getKey(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()].sort(([first], [second]) =>
    first.localeCompare(second),
  );
}

function formatTrack(track: AuditTrack): string {
  const views = track.viewCount === null ? "?" : track.viewCount.toLocaleString("en-US");

  return `#${track.id} ${track.artist} - ${track.title} (${track.year}) [${track.genres.join(", ")}] ${track.duration}s, ${views} views, yt:${track.youtubeId}`;
}

function buildMarkdownReport(data: {
  generatedAt: string;
  tracks: AuditTrack[];
  exactDuplicates: DuplicateGroup[];
  looseDuplicates: DuplicateGroup[];
  suspiciousTracks: SuspiciousTrack[];
  genreCounts: GenreCount[];
  genreVariants: GenreVariantGroup[];
}): string {
  const lines: string[] = [];
  const exactDuplicateTrackCount = data.exactDuplicates.reduce(
    (sum, group) => sum + group.tracks.length - 1,
    0,
  );
  const looseDuplicateTrackCount = data.looseDuplicates.reduce(
    (sum, group) => sum + group.tracks.length - 1,
    0,
  );
  const singleUseGenres = data.genreCounts.filter((genre) => genre.count === 1);

  lines.push(`# Track adatbázis felmérés`, "");
  lines.push(`Készült: ${data.generatedAt}`, "");
  lines.push(`## Összesítő`, "");
  lines.push(`- Dalok száma: ${data.tracks.length}`);
  lines.push(
    `- Pontos duplikációk: ${data.exactDuplicates.length} csoport, ${exactDuplicateTrackCount} fölösleges sor`,
  );
  lines.push(
    `- Laza duplikációk (fő előadó + cím mag): ${data.looseDuplicates.length} csoport, ${looseDuplicateTrackCount} fölösleges sor`,
  );
  lines.push(`- Gyanús dalok: ${data.suspiciousTracks.length}`);
  lines.push(
    `- Különböző műfajnevek: ${data.genreCounts.length}, ebből csak egyszer előforduló: ${singleUseGenres.length}`,
  );
  lines.push(`- Írásmódban eltérő műfajcsoportok: ${data.genreVariants.length}`, "");

  lines.push(`## Évtizedek`, "");
  for (const [decade, count] of countBy(data.tracks, (track) =>
    track.year < MIN_VALID_YEAR || track.year > CURRENT_YEAR
      ? "érvénytelen"
      : `${Math.floor(track.year / 10) * 10}`,
  )) {
    lines.push(`- ${decade}: ${count}`);
  }
  lines.push("");

  lines.push(`## Műfajok száma dalonként`, "");
  for (const [genreCount, count] of countBy(data.tracks, (track) =>
    String(track.genres.length).padStart(2, "0"),
  )) {
    lines.push(`- ${Number(genreCount)} műfaj: ${count} dal`);
  }
  lines.push("");

  lines.push(`## Pontos duplikációk`, "");
  lines.push(
    "Ugyanaz az előadó és cím kis- és nagybetű, ékezet és írásjel nélkül.",
    "",
  );
  for (const group of data.exactDuplicates) {
    lines.push(`- **${group.key}**`);
    for (const track of group.tracks) {
      lines.push(`  - ${formatTrack(track)}`);
    }
  }
  lines.push("");

  lines.push(`## Laza duplikációk`, "");
  lines.push(
    'Fő előadó ("The" és közreműködők nélkül) és a cím magja (zárójeles részek és " - " utáni rész nélkül). A pontos duplikációkat nem ismétli. Itt lehetnek téves találatok is.',
    "",
  );
  const exactKeys = new Set(
    data.exactDuplicates.map((group) =>
      group.tracks.map((track) => track.id).sort().join(","),
    ),
  );
  for (const group of data.looseDuplicates) {
    const ids = group.tracks.map((track) => track.id).sort().join(",");
    if (exactKeys.has(ids)) {
      continue;
    }
    lines.push(`- **${group.key}**`);
    for (const track of group.tracks) {
      lines.push(`  - ${formatTrack(track)}`);
    }
  }
  lines.push("");

  lines.push(`## Gyanús dalok`, "");
  const reasonCounts = countBy(
    data.suspiciousTracks.flatMap((item) =>
      item.reasons.map((reason) => reason.split(":")[0]),
    ),
    (reason) => reason,
  ).sort(([, first], [, second]) => second - first);
  lines.push("Okok gyakorisága:", "");
  for (const [reason, count] of reasonCounts) {
    lines.push(`- ${reason}: ${count}`);
  }
  lines.push("");
  for (const item of data.suspiciousTracks) {
    lines.push(`- ${formatTrack(item.track)}`);
    lines.push(`  - ${item.reasons.join("; ")}`);
  }
  lines.push("");

  lines.push(`## Írásmódban eltérő műfajok`, "");
  for (const group of data.genreVariants) {
    lines.push(
      `- ${group.variants.map((variant) => `"${variant.genre}" (${variant.count})`).join(", ")}`,
    );
  }
  lines.push("");

  lines.push(`## Összes műfaj gyakoriság szerint`, "");
  for (const genre of data.genreCounts) {
    lines.push(`- ${genre.genre}: ${genre.count}`);
  }
  lines.push("");

  return lines.join("\n");
}

async function main(): Promise<void> {
  const generatedAt = new Date().toISOString();
  const tracks = (await prisma.track.findMany({ orderBy: { id: "asc" } })).map(
    toAuditTrack,
  );

  const exactDuplicates = groupBy(tracks, getExactKey);
  const looseDuplicates = groupBy(tracks, getLooseKey);
  const suspiciousTracks = findSuspiciousTracks(tracks);
  const genreCounts = countGenres(tracks);
  const genreVariants = findGenreVariants(genreCounts);

  const reportData = {
    generatedAt,
    tracks,
    exactDuplicates,
    looseDuplicates,
    suspiciousTracks,
    genreCounts,
    genreVariants,
  };

  const reportDir = path.join(process.cwd(), "runtime", "reports");
  const fileStamp = generatedAt.replace(/[:.]/g, "-");
  const markdownPath = path.join(reportDir, `track-audit-${fileStamp}.md`);
  const jsonPath = path.join(reportDir, `track-audit-${fileStamp}.json`);

  await mkdir(reportDir, { recursive: true });
  await writeFile(markdownPath, buildMarkdownReport(reportData), "utf-8");
  await writeFile(jsonPath, JSON.stringify(reportData, null, 2), "utf-8");

  console.log(`Tracks: ${tracks.length}`);
  console.log(`Exact duplicate groups: ${exactDuplicates.length}`);
  console.log(`Loose duplicate groups: ${looseDuplicates.length}`);
  console.log(`Suspicious tracks: ${suspiciousTracks.length}`);
  console.log(`Distinct genres: ${genreCounts.length}`);
  console.log(`Genre spelling variant groups: ${genreVariants.length}`);
  console.log(`Markdown report: ${markdownPath}`);
  console.log(`JSON report: ${jsonPath}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
