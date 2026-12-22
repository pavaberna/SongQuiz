export const SONGS_PER_PLAYER = 5;
export const MIN_SONGS_PER_PLAYER = 3;
export const MAX_SONGS_PER_PLAYER = 10;
export const SONG_GENERATION_BUFFER_MULTIPLIER = 1.25;
// Small games need more than +25%: 3 songs would get only one spare.
export const SONG_GENERATION_MIN_EXTRA_SONGS = 2;
// Refill rounds when too few generated songs had a playable YouTube video.
export const SONG_REFILL_KNOWLEDGE_ATTEMPTS = 1;
export const SONG_REFILL_WEB_SEARCH_ATTEMPTS = 1;

export const MIN_PLAYABLE_DURATION_SECONDS = 120;
export const MAX_PLAYABLE_DURATION_SECONDS = 420;

export const CLIP_DURATION_SECONDS = 20;
export const CLIP_START_END_MARGIN_SECONDS = 40;
export const LONG_VIDEO_THRESHOLD_SECONDS = 300;
export const LONG_VIDEO_MIN_START_OFFSET_SECONDS = 90;

export const MIN_HUNGARIAN_SONG_RATIO = 0.15;
export const MAX_HUNGARIAN_SONG_RATIO = 0.35;
