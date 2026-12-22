/**
 * Why a request failed. The backend sends the first ones (backend/src/utils/appError.ts);
 * server_unavailable and network are decided in the browser.
 */
export type ApiErrorCode =
  | "gemini_quota"
  | "gemini_overloaded"
  | "gemini_auth"
  | "gemini_network"
  | "gemini_error"
  | "youtube_quota"
  | "not_enough_songs"
  | "artist_no_songs"
  | "artist_too_few_songs"
  | "server_error"
  | "server_unavailable"
  | "network";

export type ApiErrorResponse = {
  error?: string;
  code?: ApiErrorCode;
  params?: Record<string, string | number>;
};
