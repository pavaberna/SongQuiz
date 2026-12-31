const CHECK_INTERVAL_MS = 500;

type AudioProgressOptions = {
  isPaused: () => boolean;
  onStalled: () => void;
  stallMs: number;
};

export function watchAudioProgress(
  audio: HTMLAudioElement,
  { isPaused, onStalled, stallMs }: AudioProgressOptions,
): () => void {
  let lastPosition = audio.currentTime;
  let stalledMs = 0;
  let hasRetried = false;

  const interval = setInterval(() => {
    if (
      isPaused() ||
      document.visibilityState === "hidden" ||
      audio.currentTime !== lastPosition
    ) {
      lastPosition = audio.currentTime;
      stalledMs = 0;
      hasRetried = false;
      return;
    }

    stalledMs += CHECK_INTERVAL_MS;

    if (stalledMs >= stallMs) {
      clearInterval(interval);
      onStalled();
      return;
    }

    if (!hasRetried && stalledMs >= stallMs / 2) {
      hasRetried = true;
      void audio.play().catch(() => undefined);
    }
  }, CHECK_INTERVAL_MS);

  return () => clearInterval(interval);
}
