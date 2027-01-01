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
  | "audio_unreadable"
  | "speech_to_text_error"
  | "game_replaced"
  | "account_not_allowed"
  | "login_failed"
  | "too_many_requests"
  | "server_error"
  | "server_unavailable"
  | "network";

export type ApiErrorResponse = {
  error?: string;
  code?: ApiErrorCode;
  params?: Record<string, string | number>;
};
