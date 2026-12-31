import axios from "axios";
import { google } from "googleapis";
import { parse, toSeconds } from "iso8601-duration";
import YouTube from "youtube-sr";
import type { Video } from "youtube-sr";
import {
  MIN_PLAYABLE_DURATION_SECONDS,
  MAX_PLAYABLE_DURATION_SECONDS,
} from "../config/songRules";
import {
  type FindYoutubeVideoParams,
  type YoutubeSongMatch,
  type YoutubeVideoMatch,
} from "../types/youtube";
import { correctSongMetadata } from "./songMetadataCorrectionService";
import { findBlockedYoutubeIds } from "./trackRepository";
import { validateSongVideo } from "./youtubeVideoValidator";

const pacificDateFormatter = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "America/Los_Angeles",
  year: "numeric",
});

const MAX_VIDEOS_PER_REQUEST = 50;

let quotaExhaustedDate: string | null = null;

export class YoutubeQuotaExceededError extends Error {
  constructor() {
    super("YouTube search quota is exhausted for today.");
    this.name = "YoutubeQuotaExceededError";
  }
}

export function isYoutubeQuotaExceededError(
  error: unknown,
): error is YoutubeQuotaExceededError {
  return error instanceof YoutubeQuotaExceededError;
}

function isPlayableDuration(duration: number): boolean {
  return (
    duration >= MIN_PLAYABLE_DURATION_SECONDS &&
    duration <= MAX_PLAYABLE_DURATION_SECONDS
  );
}

function parseYoutubeDuration(duration: string): number {
  return toSeconds(parse(duration));
}

function getPacificDateKey(): string {
  return pacificDateFormatter.format(new Date());
}

function isYoutubeQuotaCurrentlyExhausted(): boolean {
  if (quotaExhaustedDate === null) {
    return false;
  }

  if (quotaExhaustedDate !== getPacificDateKey()) {
    quotaExhaustedDate = null;
    return false;
  }

  return true;
}

type GoogleApiError = {
  code?: number;
  message?: string;
  response?: {
    data?: {
      error?: {
        errors?: { message?: string; reason?: string }[];
      };
    };
    status?: number;
  };
};

const QUOTA_REASONS = new Set([
  "quotaExceeded",
  "dailyLimitExceeded",
  "rateLimitExceeded",
  "userRateLimitExceeded",
]);

function getGoogleErrorTexts(error: unknown): string[] {
  const googleError = error as GoogleApiError;

  return [
    googleError.message ?? "",
    ...(googleError.response?.data?.error?.errors?.map(
      (item) => item.message ?? "",
    ) ?? []),
  ];
}

function isGoogleQuotaExceededError(error: unknown): boolean {
  const googleError = error as GoogleApiError;
  const status = googleError.response?.status ?? googleError.code;
  const reasons =
    googleError.response?.data?.error?.errors?.map((item) => item.reason) ?? [];

  return (
    (status === 403 || status === 429) &&
    (reasons.some((reason) => reason !== undefined && QUOTA_REASONS.has(reason)) ||
      getGoogleErrorTexts(error).some((text) => /quota exceeded/i.test(text)))
  );
}

function isGoogleDailyQuotaError(error: unknown): boolean {
  const reasons =
    (error as GoogleApiError).response?.data?.error?.errors?.map(
      (item) => item.reason,
    ) ?? [];

  return (
    reasons.some(
      (reason) => reason === "quotaExceeded" || reason === "dailyLimitExceeded",
    ) || getGoogleErrorTexts(error).some((text) => /per day/i.test(text))
  );
}

function createYoutubeClient() {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY is missing.");
  }

  return google.youtube({
    version: "v3",
    auth: apiKey,
  });
}

async function runYoutubeRequest<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (isGoogleQuotaExceededError(error)) {
      if (isGoogleDailyQuotaError(error)) {
        quotaExhaustedDate = getPacificDateKey();
      }

      throw new YoutubeQuotaExceededError();
    }

    throw error;
  }
}

export async function findYoutubeVideoForSong(
  params: FindYoutubeVideoParams,
): Promise<YoutubeSongMatch> {
  const query = `${params.artist} ${params.title} official audio`;

  if (isYoutubeQuotaCurrentlyExhausted()) {
    return findYoutubeVideoOrQuotaError(
      params,
      query,
      new YoutubeQuotaExceededError(),
    );
  }

  try {
    return await findYoutubeVideoUsingOfficialApi(params, query);
  } catch (error) {
    if (isYoutubeQuotaExceededError(error)) {
      console.warn(
        "YouTube API quota exhausted, falling back to youtube-sr search.",
      );

      return findYoutubeVideoOrQuotaError(params, query, error);
    }

    throw error;
  }
}

class FallbackSearchUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `youtube-sr search failed: ${cause instanceof Error ? cause.message : "unknown error"}`,
    );
    this.name = "FallbackSearchUnavailableError";
  }
}

async function findYoutubeVideoOrQuotaError(
  params: FindYoutubeVideoParams,
  query: string,
  quotaError: YoutubeQuotaExceededError,
): Promise<YoutubeSongMatch> {
  try {
    return await findYoutubeVideoUsingFallbackSearch(params, query);
  } catch (fallbackError) {
    if (fallbackError instanceof FallbackSearchUnavailableError) {
      console.warn("Fallback YouTube search is unavailable:", fallbackError.message);
      throw quotaError;
    }

    throw fallbackError;
  }
}

async function findYoutubeVideoUsingOfficialApi(
  params: FindYoutubeVideoParams,
  query: string,
): Promise<YoutubeSongMatch> {
  const youtube = createYoutubeClient();

  const searchResponse = await runYoutubeRequest(() =>
    youtube.search.list({
      part: ["snippet"],
      q: query,
      maxResults: 5,
      type: ["video"],
      regionCode: "HU",
      relevanceLanguage: "hu",
    }),
  );

  const youtubeIds =
    searchResponse.data.items
      ?.map((item) => item.id?.videoId)
      .filter((videoId): videoId is string => Boolean(videoId)) ?? [];

  if (youtubeIds.length === 0) {
    throw new Error(`No YouTube video found for: ${query}`);
  }

  const videoResponse = await runYoutubeRequest(() =>
    youtube.videos.list({
      part: ["contentDetails", "snippet", "statistics", "status"],
      id: youtubeIds,
    }),
  );

  const videoMatches: YoutubeVideoMatch[] = [];

  for (const video of videoResponse.data.items ?? []) {
    const youtubeId = video.id;
    const durationText = video.contentDetails?.duration;
    const videoTitle = video.snippet?.title;
    const channelTitle = video.snippet?.channelTitle;
    const description = (video.snippet?.description ?? "").slice(0, 1000);
    const embeddable = video.status?.embeddable;
    const viewCount = Number(video.statistics?.viewCount);

    if (
      !youtubeId ||
      !durationText ||
      !videoTitle ||
      !channelTitle ||
      !Number.isSafeInteger(viewCount) ||
      embeddable !== true
    ) {
      continue;
    }

    const duration = parseYoutubeDuration(durationText);

    if (!isPlayableDuration(duration)) {
      continue;
    }

    videoMatches.push({
      youtubeId,
      duration,
      videoTitle,
      channelTitle,
      description,
      embeddable,
      viewCount,
    });
  }

  return selectMatchingVideo(params, videoMatches, query);
}

export async function fetchYoutubeViewCounts(
  youtubeIds: string[],
): Promise<Map<string, number>> {
  const viewCounts = new Map<string, number>();

  if (isYoutubeQuotaCurrentlyExhausted()) {
    return viewCounts;
  }

  const youtube = createYoutubeClient();

  for (
    let start = 0;
    start < youtubeIds.length;
    start += MAX_VIDEOS_PER_REQUEST
  ) {
    const response = await runYoutubeRequest(() =>
      youtube.videos.list({
        part: ["statistics"],
        id: youtubeIds.slice(start, start + MAX_VIDEOS_PER_REQUEST),
        maxResults: MAX_VIDEOS_PER_REQUEST,
      }),
    );

    for (const video of response.data.items ?? []) {
      const viewCount = Number(video.statistics?.viewCount);

      if (video.id && Number.isSafeInteger(viewCount)) {
        viewCounts.set(video.id, viewCount);
      }
    }
  }

  return viewCounts;
}

const FALLBACK_NETWORK_ERROR =
  /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|socket|network|status code|\b(403|429|5\d\d)\b|captcha/i;

async function searchWithYoutubeSr(
  params: FindYoutubeVideoParams,
  query: string,
): Promise<Video[]> {
  const queries = [query, `${params.artist} ${params.title}`];
  let lastError: unknown;

  for (const currentQuery of queries) {
    try {
      return await YouTube.search(currentQuery, { limit: 8, type: "video" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      if (FALLBACK_NETWORK_ERROR.test(message)) {
        throw new FallbackSearchUnavailableError(error);
      }

      lastError = error;
      console.warn(`youtube-sr could not parse the results for "${currentQuery}": ${message}`);
    }
  }

  throw new Error(
    `youtube-sr could not read the search results: ${lastError instanceof Error ? lastError.message : "unknown error"}`,
  );
}

async function findYoutubeVideoUsingFallbackSearch(
  params: FindYoutubeVideoParams,
  query: string,
): Promise<YoutubeSongMatch> {
  const searchResults = await searchWithYoutubeSr(params, query);

  const videoMatches: YoutubeVideoMatch[] = [];

  for (const video of searchResults) {
    const youtubeId = video.id;
    const videoTitle = video.title;
    const channelTitle = video.channel?.name;
    const viewCount = video.views;

    if (
      !youtubeId ||
      !videoTitle ||
      !channelTitle ||
      video.duration == null ||
      !Number.isSafeInteger(viewCount)
    ) {
      continue;
    }

    const duration = Math.round(video.duration / 1000);

    if (!isPlayableDuration(duration)) {
      continue;
    }

    videoMatches.push({
      youtubeId,
      duration,
      videoTitle,
      channelTitle,
      description: (video.description ?? "").slice(0, 1000),
      embeddable: true,
      viewCount,
    });
  }

  return selectMatchingVideo(
    params,
    videoMatches,
    query,
    isYoutubeVideoEmbeddable,
  );
}

export async function findYoutubeVideoUsingScraperOnly(
  params: FindYoutubeVideoParams,
): Promise<YoutubeSongMatch> {
  const query = `${params.artist} ${params.title} official audio`;

  return findYoutubeVideoUsingFallbackSearch(params, query);
}

export async function isYoutubeVideoEmbeddable(
  youtubeId: string,
): Promise<boolean> {
  try {
    await axios.get("https://www.youtube.com/oembed", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      },
      params: {
        format: "json",
        url: `https://www.youtube.com/watch?v=${youtubeId}`,
      },
      timeout: 5000,
    });

    return true;
  } catch {
    return false;
  }
}

async function selectMatchingVideo(
  params: FindYoutubeVideoParams,
  videoMatches: YoutubeVideoMatch[],
  query: string,
  verifyEmbeddable?: (youtubeId: string) => Promise<boolean>,
): Promise<YoutubeSongMatch> {
  let correctionAttempted = false;
  const rejectionReasons: string[] = [];

  if (videoMatches.length === 0) {
    rejectionReasons.push(
      "no candidate videos survived the duration/field filter",
    );
  }

  const blockedYoutubeIds = await findBlockedYoutubeIds(
    videoMatches.map(({ youtubeId }) => youtubeId),
  );

  for (const videoMatch of videoMatches) {
    if (blockedYoutubeIds.has(videoMatch.youtubeId)) {
      rejectionReasons.push(
        `"${videoMatch.videoTitle}" -> failed to play earlier`,
      );
      continue;
    }

    const validation = validateSongVideo(params, videoMatch);

    if (validation.blocked) {
      rejectionReasons.push(
        `"${videoMatch.videoTitle}" -> blocked word in title`,
      );
      continue;
    }

    if (!validation.artistMatches) {
      rejectionReasons.push(`"${videoMatch.videoTitle}" -> artist mismatch`);
      continue;
    }

    if (verifyEmbeddable && !(await verifyEmbeddable(videoMatch.youtubeId))) {
      rejectionReasons.push(`"${videoMatch.videoTitle}" -> not embeddable`);
      continue;
    }

    if (!correctionAttempted) {
      correctionAttempted = true;

      try {
        const correctedSong = await correctSongMetadata(params, videoMatch);

        const correctedValidation = validateSongVideo(
          correctedSong,
          videoMatch,
        );

        if (
          !correctedValidation.blocked &&
          correctedValidation.artistMatches &&
          correctedValidation.titleMatches
        ) {
          return {
            ...videoMatch,
            ...correctedSong,
          };
        }
      } catch (error) {
        console.warn("Song metadata correction failed:", error);
      }
    }

    if (validation.titleMatches) {
      return {
        ...videoMatch,
        ...params,
      };
    }

    rejectionReasons.push(`"${videoMatch.videoTitle}" -> title mismatch`);
  }

  const reasonSummary = rejectionReasons.slice(0, 5).join("; ");

  throw new Error(
    `No matching playable YouTube video found for: ${query}${reasonSummary ? ` (${reasonSummary})` : ""}`,
  );
}
