const SILENT_AUDIO_SOURCE =
  "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

export function unlockAudioElement(audio: HTMLAudioElement): void {
  if (!audio.paused) {
    return;
  }

  audio.removeAttribute("crossorigin");
  audio.src = SILENT_AUDIO_SOURCE;
  audio.load();

  void audio
    .play()
    .then(() => {
      if (audio.getAttribute("src") !== SILENT_AUDIO_SOURCE) {
        return;
      }

      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Error && error.name === "AbortError")) {
        console.error("Failed to unlock sound playback.", error);
      }
    });
}
