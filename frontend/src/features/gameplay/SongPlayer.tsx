import YouTube, { type YouTubePlayer, type YouTubeProps } from "react-youtube";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SongPlayerProps } from "../../types/songPlayer";
import { TimedProgressBar } from "../../components/ui/TimedProgressBar";
import { PlayingCoverAnimation } from "./PlayingCoverAnimation";

const AUTOPLAY_CHECK_DELAY_MS = 2000;
const COMPLETION_TOLERANCE_MS = 2000;
/**
 * The microphone opens this long before the clip ends, so a Bluetooth
 * headset or car has switched to its microphone mode when the answer starts.
 */
export const NEAR_END_LEAD_SECONDS = 2;
const NEAR_END_CHECK_INTERVAL_MS = 250;

export function SongPlayer({
  clipDuration,
  isCovered,
  isPaused,
  onComplete,
  onError,
  onNearEnd,
  startOffset,
  youtubeId,
  manualPlayText,
  playbackId,
}: SongPlayerProps) {
  const autoplayTimerRef = useRef<number | null>(null);
  const activePlaybackKeyRef = useRef<string | null>(null);
  const completedPlaybackKeyRef = useRef<string | null>(null);
  const playbackStartedAtRef = useRef<number | null>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const isPausedRef = useRef(isPaused);
  const [activePlaybackKey, setActivePlaybackKey] = useState<string | null>(
    null,
  );
  const [manualPlayRequired, setManualPlayRequired] = useState(false);
  const nearEndPlaybackKeyRef = useRef<string | null>(null);
  const onNearEndRef = useRef(onNearEnd);

  useEffect(() => {
    onNearEndRef.current = onNearEnd;
  }, [onNearEnd]);

  // Watches the real playback position (pauses and buffering included).
  useEffect(() => {
    if (isPaused) {
      // Gameplay closes the early microphone on pause: open it again later.
      nearEndPlaybackKeyRef.current = null;
      return;
    }

    if (activePlaybackKey !== playbackId) {
      return;
    }

    const intervalId = window.setInterval(() => {
      const player = playerRef.current;

      if (player === null || nearEndPlaybackKeyRef.current === playbackId) {
        return;
      }

      const position = Number(player.getCurrentTime());

      if (
        Number.isFinite(position) &&
        position >= startOffset + clipDuration - NEAR_END_LEAD_SECONDS
      ) {
        nearEndPlaybackKeyRef.current = playbackId;
        onNearEndRef.current?.(playbackId);
      }
    }, NEAR_END_CHECK_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [activePlaybackKey, clipDuration, isPaused, playbackId, startOffset]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const startClip = useCallback(
    (player: YouTubePlayer) => {
      if (autoplayTimerRef.current !== null) {
        window.clearTimeout(autoplayTimerRef.current);
      }

      activePlaybackKeyRef.current = null;
      completedPlaybackKeyRef.current = null;
      playbackStartedAtRef.current = null;
      setActivePlaybackKey(null);
      setManualPlayRequired(false);

      const video = {
        videoId: youtubeId,
        startSeconds: startOffset,
        endSeconds: startOffset + clipDuration,
      };

      if (isPausedRef.current) {
        player.cueVideoById(video);
        return;
      }

      player.loadVideoById(video);

      autoplayTimerRef.current = window.setTimeout(() => {
        autoplayTimerRef.current = null;
        setManualPlayRequired(true);
      }, AUTOPLAY_CHECK_DELAY_MS);
    },
    [clipDuration, startOffset, youtubeId],
  );

  useEffect(() => {
    return () => {
      if (autoplayTimerRef.current !== null) {
        window.clearTimeout(autoplayTimerRef.current);
      }

      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;

    if (player === null) {
      return;
    }

    if (isPaused) {
      player.pauseVideo();
      return;
    }

    player.playVideo();
  }, [isPaused]);

  useEffect(() => {
    const player = playerRef.current;

    if (player !== null) {
      startClip(player);
    }
  }, [startClip]);

  const options: YouTubeProps["opts"] = {
    height: "100%",
    width: "100%",
    playerVars: {
      controls: 0,
      disablekb: 1,
      origin: window.location.origin,
      playsinline: 1,
    },
  };

  const handleReady: YouTubeProps["onReady"] = (event) => {
    playerRef.current = event.target;
    startClip(event.target);
  };

  const handlePlay: YouTubeProps["onPlay"] = () => {
    if (autoplayTimerRef.current !== null) {
      window.clearTimeout(autoplayTimerRef.current);
      autoplayTimerRef.current = null;
    }

    if (activePlaybackKeyRef.current !== playbackId) {
      activePlaybackKeyRef.current = playbackId;
      playbackStartedAtRef.current = performance.now();
    }

    setActivePlaybackKey(playbackId);
    setManualPlayRequired(false);
  };

  const handleManualPlay = () => {
    if (!manualPlayRequired || playerRef.current === null) {
      return;
    }

    try {
      startClip(playerRef.current);
    } catch {
      onError("The song could not be started.");
    }
  };

  const handleEnd: YouTubeProps["onEnd"] = (event) => {
    const playbackStartedAt = playbackStartedAtRef.current;
    const minimumPlaybackDurationMs = Math.max(
      0,
      clipDuration * 1000 - COMPLETION_TOLERANCE_MS,
    );
    const minimumExpectedPosition =
      startOffset + clipDuration - COMPLETION_TOLERANCE_MS / 1000;
    const currentPosition = event.target.getCurrentTime();

    if (
      activePlaybackKeyRef.current !== playbackId ||
      completedPlaybackKeyRef.current === playbackId ||
      playbackStartedAt === null ||
      performance.now() - playbackStartedAt < minimumPlaybackDurationMs ||
      !Number.isFinite(currentPosition) ||
      currentPosition < minimumExpectedPosition
    ) {
      return;
    }

    completedPlaybackKeyRef.current = playbackId;
    activePlaybackKeyRef.current = null;
    playbackStartedAtRef.current = null;
    setActivePlaybackKey(null);
    event.target.pauseVideo();
    onComplete(playbackId);
    if (autoplayTimerRef.current !== null) {
      window.clearTimeout(autoplayTimerRef.current);
      autoplayTimerRef.current = null;
    }
    setManualPlayRequired(false);
  };

  const handleError: YouTubeProps["onError"] = (event) => {
    onError(`YouTube player error: ${event.data}.`);
  };

  return (
    <div className="flex w-full max-w-[480px] flex-col gap-2.5">
      <div className="relative h-[220px] w-full overflow-hidden rounded-[1.25rem] border border-cyan-400/25 bg-black shadow-[0_0_40px_rgba(6,182,212,0.18)] sm:h-[270px]">
        <YouTube
          className="h-full w-full"
          iframeClassName="h-full w-full"
          onReady={handleReady}
          onPlay={handlePlay}
          onEnd={handleEnd}
          onError={handleError}
          opts={options}
        />
        {isCovered && manualPlayRequired && (
          <button
            className="absolute inset-0 z-10"
            onClick={handleManualPlay}
            type="button"
          >
            <PlayingCoverAnimation isPlaying={false} text={manualPlayText} />
          </button>
        )}

        {isCovered && !manualPlayRequired && (
          <div className="absolute inset-0 z-10">
            <PlayingCoverAnimation isPaused={isPaused} isPlaying />
          </div>
        )}
      </div>

      <TimedProgressBar
        durationSeconds={clipDuration}
        isPaused={isPaused}
        isRunning={activePlaybackKey === playbackId}
      />
    </div>
  );
}
