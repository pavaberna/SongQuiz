export const MAX_SONG_REPLACEMENTS_PER_TURN = 3;

const REPLACEABLE_PLAYER_ERROR_CODES = new Set([2, 5, 100, 101, 150]);

export function isReplaceablePlayerError(errorCode: number): boolean {
  return REPLACEABLE_PLAYER_ERROR_CODES.has(errorCode);
}
