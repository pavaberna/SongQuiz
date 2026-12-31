const YOUTUBE_API_URL = "https://www.youtube.com/iframe_api";

type YouTubeWindow = Window & {
  YT?: { Player?: unknown; loading?: number };
};

export function reloadYouTubeApi(): void {
  const youtube = (window as YouTubeWindow).YT;

  if (youtube?.Player) {
    return;
  }

  if (youtube) {
    youtube.loading = 0;
  }

  const script = document.createElement("script");

  script.async = true;
  script.src = YOUTUBE_API_URL;
  document.head.append(script);
}
