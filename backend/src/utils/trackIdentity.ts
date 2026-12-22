/**
 * Song identity helpers for the Track table scripts (audit and fix):
 * exact and loose duplicate keys.
 */
import type { Track } from "@prisma/client";

export type AuditTrack = {
  id: number;
  youtubeId: string;
  artist: string;
  title: string;
  year: number;
  genres: string[];
  duration: number;
  viewCount: number | null;
  originCountry: string | null;
  createdAt: string;
};

export type DuplicateGroup = {
  key: string;
  tracks: AuditTrack[];
};

export function toAuditTrack(track: Track): AuditTrack {
  return {
    id: track.id,
    youtubeId: track.youtubeId,
    artist: track.artist,
    title: track.title,
    year: track.year,
    genres: track.genres,
    duration: track.duration,
    viewCount: track.viewCount === null ? null : Number(track.viewCount),
    originCountry: track.originCountry,
    createdAt: track.createdAt.toISOString(),
  };
}

function removeDiacritics(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

export function normalizeText(text: string): string {
  return removeDiacritics(text.toLowerCase())
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function getWords(text: string): string[] {
  return normalizeText(text).split(" ").filter(Boolean);
}

/** Exact identity: same artist and title after case, accent and punctuation cleanup. */
export function getExactKey(track: AuditTrack): string {
  return `${normalizeText(track.artist)} | ${normalizeText(track.title)}`;
}

/** Main artist only: drops "The", featured artists and anything after "&", "x", "and". */
export function getMainArtist(artist: string): string {
  const mainArtist = normalizeText(artist)
    .split(/ (?:feat|featuring|ft|vs|with|x|and|es|és) /)[0]
    .replace(/^the /, "");

  return mainArtist.trim();
}

/** Core title: drops bracketed parts, "feat." credits and text after " - ". */
export function getCoreTitle(title: string): string {
  const withoutBrackets = title
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .split(" - ")[0]
    .split(/\b(?:feat|ft)\.?\s/i)[0];

  return normalizeText(withoutBrackets);
}

/** Loose identity: catches "The X" vs "X", featured artists, "(Remastered)". */
export function getLooseKey(track: AuditTrack): string {
  return `${getMainArtist(track.artist)} | ${getCoreTitle(track.title)}`;
}

export function groupBy(
  tracks: AuditTrack[],
  getKey: (track: AuditTrack) => string,
): DuplicateGroup[] {
  const groups = new Map<string, AuditTrack[]>();

  for (const track of tracks) {
    const key = getKey(track);
    groups.set(key, [...(groups.get(key) ?? []), track]);
  }

  return [...groups.entries()]
    .filter(([, groupTracks]) => groupTracks.length > 1)
    .map(([key, groupTracks]) => ({ key, tracks: groupTracks }))
    .sort((first, second) => second.tracks.length - first.tracks.length);
}
