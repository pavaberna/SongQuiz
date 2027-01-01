import YouTube, { type YouTubePlayer, type YouTubeProps } from "react-youtube";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SongPlayerProps } from "../../types/songPlayer";
import { TimedProgressBar } from "../../components/ui/TimedProgressBar";
import { PlayingCoverAnimation } from "./PlayingCoverAnimation";
import {
  createPlaybackWatchdog,
  type PlaybackWatchdog,
} from "./playbackWatchdog";
import { reloadYouTubeApi } from "./reloadYouTubeApi";

const PLAYBACK_CHECK_INTERVAL_MS = 250;
const COMPLETION_TOLERANCE_MS = 2000;

export function SongPlayer({
  clipDuration,
  isCovered,
  isPaused,
  onComplete,
  onError,
  startOffset,
  youtubeId,
  manualPlayText,
  playbackId,
}: SongPlayerProps) {
  const watchdogRef = useRef<PlaybackWatchdog | null>(null);
  const hasFailedRef = useRef(false);
  const activePlaybackKeyRef = useRef<string | null>(null);
  const completedPlaybackKeyRef = useRef<string | null>(null);
  const playbackStartedAtRef = useRef<number | null>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const isPausedRef = useRef(isPaused);
  const [activePlaybackKey, setActivePlaybackKey] = useState<string | null>(
    null,
  );
  const [manualPlayRequired, setManualPlayRequired] = useState(false);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const startClip = useCallback(
    (player: YouTubePlayer) => {
      watchdogRef.current = createPlaybackWatchdog(startOffset, clipDuration);
      hasFailedRef.current = false;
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
    },
    [clipDuration, startOffset, youtubeId],
  );

  useEffect(() => {
    return () => {
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;

    if (player !== null) {
      startClip(player);
    }
  }, [startClip]);

  useEffect(() => {
    const player = playerRef.current;

    if (isPaused) {
      player?.pauseVideo();
      return;
    }

    watchdogRef.current?.forgetWaiting();

    if (player === null) {
      if (hasFailedRef.current) {
        hasFailedRef.current = false;
        reloadYouTubeApi();
      }

      return;
    }

    if (hasFailedRef.current) {
      startClip(player);
      return;
    }

    player.playVideo();
  }, [isPaused, startClip]);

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

  function completeClip(player: YouTubePlayer): void {
    completedPlaybackKeyRef.current = playbackId;
    activePlaybackKeyRef.current = null;
    playbackStartedAtRef.current = null;
    setActivePlaybackKey(null);
    player.pauseVideo();
    onComplete(playbackId);
    setManualPlayRequired(false);
  }

  function failClip(message: string, errorCode?: number): void {
    hasFailedRef.current = true;
    onError(message, errorCode);
  }

  function checkPlayback(elapsedMs: number): void {
    if (
      hasFailedRef.current ||
      completedPlaybackKeyRef.current === playbackId
    ) {
      return;
    }

    watchdogRef.current ??= createPlaybackWatchdog(startOffset, clipDuration);

    const player = playerRef.current;
    const action = watchdogRef.current.check({
      elapsedMs,
      position: player?.getCurrentTime?.() ?? null,
      state: player?.getPlayerState?.() ?? null,
    });

    if (action === "ask_for_tap") {
      setManualPlayRequired(true);
    } else if (action === "nudge") {
      player?.playVideo();
    } else if (action === "complete" && player !== null) {
      completeClip(player);
    } else if (action === "fail") {
      failClip(`The song stopped loading (${youtubeId}).`);
    }
  }

  const checkPlaybackRef = useRef(checkPlayback);

  useEffect(() => {
    checkPlaybackRef.current = checkPlayback;
  });

  useEffect(() => {
    if (isPaused) {
      return;
    }

    let lastCheckAt = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - lastCheckAt;

      lastCheckAt = now;
      checkPlaybackRef.current(elapsedMs);
    }, PLAYBACK_CHECK_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [isPaused]);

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

    completeClip(event.target);
  };

  const handleError: YouTubeProps["onError"] = (event) => {
    failClip(`YouTube player error: ${event.data} (${youtubeId}).`, event.data);
  };

  return (
    <div className="flex w-full max-w-[480px] flex-col gap-2.5">
      <div className="song-player-frame relative h-[220px] w-full overflow-hidden rounded-[1.25rem] border border-cyan-400/25 bg-black shadow-[0_0_40px_rgba(6,182,212,0.18)] sm:h-[270px]">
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
          <>
            <div className="pointer-events-none absolute inset-0 z-10">
              <PlayingCoverAnimation isPlaying={false} text={manualPlayText} />
            </div>
            {["top-0", "bottom-0"].map((position) => (
              <button
                aria-label={manualPlayText}
                className={`absolute inset-x-0 z-10 h-[30%] cursor-pointer ${position}`}
                key={position}
                onClick={handleManualPlay}
                type="button"
              />
            ))}
          </>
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
