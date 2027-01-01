import type { AdminErrorEntry } from "../../types/admin";
import type { GameLanguage } from "../../types/language";

const errorTypes: {
  labels: Record<GameLanguage, string>;
  matches: (error: AdminErrorEntry) => boolean;
}[] = [
  {
    labels: {
      hu: "A YouTube-videót nem lehetett lejátszani",
      en: "The YouTube video could not be played",
    },
    matches: ({ message }) => /YouTube player/i.test(message),
  },
  {
    labels: {
      hu: "Elfogyott a napi YouTube-keret",
      en: "The daily YouTube quota was used up",
    },
    matches: ({ message }) => /youtube.*quota|quota.*youtube/i.test(message),
  },
  {
    labels: { hu: "A Gemini túlterhelt volt", en: "Gemini was overloaded" },
    matches: ({ message }) => /UNAVAILABLE|high demand|overloaded/i.test(message),
  },
  {
    labels: {
      hu: "A Gemini elérte a használati keretét",
      en: "Gemini reached its usage limit",
    },
    matches: ({ message }) => /RESOURCE_EXHAUSTED|quota/i.test(message),
  },
  {
    labels: {
      hu: "Nem volt elég lejátszható dal",
      en: "There were not enough playable songs",
    },
    matches: ({ message }) => /Not enough playable songs/i.test(message),
  },
  {
    labels: { hu: "Sérült volt a felvétel", en: "The recording was damaged" },
    matches: ({ message }) => /might be corrupted/i.test(message),
  },
  {
    labels: {
      hu: "Megszakadt a kapcsolat a szerverrel",
      en: "The connection to the server was lost",
    },
    matches: ({ message }) =>
      /^Load failed|Failed to fetch|NetworkError|server did not answer/i.test(
        message,
      ),
  },
  {
    labels: { hu: "Gond volt a mikrofonnal", en: "Microphone problem" },
    matches: ({ message }) =>
      /microphone|permission denied|audio recording|no audio was recorded/i.test(
        message,
      ),
  },
  {
    labels: {
      hu: "Hiba az oldal megjelenítésében",
      en: "The page could not be shown",
    },
    matches: ({ source }) => source.startsWith("react_"),
  },
  {
    labels: { hu: "Hiba a játék indításakor", en: "Error while starting a game" },
    matches: ({ source }) => source === "game_setup",
  },
  {
    labels: { hu: "Hiba a szerveren", en: "Server error" },
    matches: ({ source }) => source === "backend_api",
  },
];

const devicePatterns: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh/, "Mac"],
];

export function describeError(
  error: AdminErrorEntry,
  language: GameLanguage,
): string {
  const type = errorTypes.find(({ matches }) => matches(error));

  return (
    type?.labels[language] ??
    (language === "hu" ? "Hiba játék közben" : "Error during the game")
  );
}

export function getDeviceName(userAgent: string | undefined): string | null {
  return (
    devicePatterns.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1] ??
    null
  );
}
