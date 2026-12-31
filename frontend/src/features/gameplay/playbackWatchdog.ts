export const PLAYER_STATE = { buffering: 3, ended: 0, playing: 1 } as const;

export type PlaybackAction = "none" | "ask_for_tap" | "nudge" | "complete" | "fail";

type PlaybackSample = {
  elapsedMs: number;
  position: number | null;
  state: number | null;
};

export type PlaybackWatchdog = {
  check: (sample: PlaybackSample) => PlaybackAction;
  forgetWaiting: () => void;
};

const MAX_SAMPLE_MS = 2000;
const TAP_PROMPT_MS = 2000;
const TAP_TIMEOUT_MS = 60000;
const LOADING_TIMEOUT_MS = 20000;
const SILENT_PLAYING_TIMEOUT_MS = 40000;
const NUDGE_MS = 5000;
const ENDED_CONFIRMATION_MS = 1500;
const POSITION_TOLERANCE_MS = 2000;
const OVERTIME_MS = 3000;

export function createPlaybackWatchdog(
  startOffset: number,
  clipDuration: number,
): PlaybackWatchdog {
  const clipMs = clipDuration * 1000;
  let lastPosition: number | null = null;
  let playedMs = 0;
  let unmovedMs = 0;
  let endedMs = 0;
  let hasAskedForTap = false;
  let hasNudged = false;

  function forgetWaiting(): void {
    unmovedMs = 0;
    endedMs = 0;
    hasAskedForTap = false;
    hasNudged = false;
  }

  function check({ elapsedMs, position, state }: PlaybackSample): PlaybackAction {
    const sampleMs = Math.min(elapsedMs, MAX_SAMPLE_MS);
    const hasMoved =
      state === PLAYER_STATE.playing &&
      position !== null &&
      lastPosition !== null &&
      position !== lastPosition;

    lastPosition = position;
    unmovedMs += sampleMs;

    if (hasMoved) {
      playedMs += Math.min(unmovedMs, MAX_SAMPLE_MS);
      forgetWaiting();
    }

    const hasReachedEnd =
      position !== null &&
      position >= startOffset + clipDuration &&
      playedMs >= clipMs - POSITION_TOLERANCE_MS;

    if (hasReachedEnd || playedMs >= clipMs + OVERTIME_MS) {
      return "complete";
    }

    if (playedMs > 0 && state === PLAYER_STATE.ended) {
      endedMs += sampleMs;

      return endedMs >= ENDED_CONFIRMATION_MS ? "complete" : "none";
    }

    endedMs = 0;

    const isWaitingForTap =
      playedMs === 0 &&
      state !== null &&
      state !== PLAYER_STATE.buffering &&
      state !== PLAYER_STATE.playing;
    const timeoutMs = isWaitingForTap
      ? TAP_TIMEOUT_MS
      : state === PLAYER_STATE.playing
        ? SILENT_PLAYING_TIMEOUT_MS
        : LOADING_TIMEOUT_MS;

    if (unmovedMs >= timeoutMs) {
      return "fail";
    }

    if (playedMs === 0) {
      if (
        !hasAskedForTap &&
        state !== null &&
        state !== PLAYER_STATE.playing &&
        unmovedMs >= TAP_PROMPT_MS
      ) {
        hasAskedForTap = true;
        return "ask_for_tap";
      }

      return "none";
    }

    if (!hasNudged && unmovedMs >= NUDGE_MS) {
      hasNudged = true;
      return "nudge";
    }

    return "none";
  }

  return { check, forgetWaiting };
}
