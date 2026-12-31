export const REQUEST_LIMIT_WINDOW_MS = 10 * 60 * 1000;

export const requestLimits = {
  song_list: 15,
  artist_lookup: 30,
  song_replacement: 30,
  preparation: 150,
  speech: 150,
  voice: 300,
} as const;

export type RequestLimitName = keyof typeof requestLimits;

export const limitedPaths: Partial<Record<string, RequestLimitName>> = {
  "/gemini-songs": "song_list",
  "/interpret-artist": "artist_lookup",
  "/replace-unplayable-song": "song_replacement",
  "/prepare-game-session": "preparation",
  "/youtube-song": "preparation",
  "/enrich-next-song": "preparation",
  "/enrich-songs": "preparation",
  "/transcribe-audio": "speech",
  "/submit-audio-answer": "speech",
  "/voice-line-audio": "voice",
  "/voice-line-audio-preview": "voice",
};
