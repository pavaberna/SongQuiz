import { useEffect } from "react";

export function useWakeLock(isActive: boolean): void {
  useEffect(() => {
    if (!isActive || !("wakeLock" in navigator)) {
      return;
    }

    let isCancelled = false;
    let isRequesting = false;
    let wakeLock: WakeLockSentinel | null = null;

    async function requestWakeLock(): Promise<void> {
      if (
        isCancelled ||
        isRequesting ||
        document.visibilityState !== "visible" ||
        (wakeLock !== null && !wakeLock.released)
      ) {
        return;
      }

      isRequesting = true;

      try {
        wakeLock = await navigator.wakeLock.request("screen");

        if (isCancelled) {
          await wakeLock.release();
        }
      } catch (error) {
        console.warn("The screen may turn off during the game.", error);
      } finally {
        isRequesting = false;
      }
    }

    function handleVisibilityChange(): void {
      void requestWakeLock();
    }

    void requestWakeLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isCancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void wakeLock?.release().catch(() => undefined);
    };
  }, [isActive]);
}
