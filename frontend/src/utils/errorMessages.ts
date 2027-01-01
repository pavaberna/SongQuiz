import { ApiError } from "../api/apiError";
import type { ApiErrorCode } from "../types/api";
import type { GameLanguage } from "../types/language";

type ErrorParams = Record<string, string | number> | undefined;

const errorReasonMessages: Record<
  GameLanguage,
  Record<ApiErrorCode, (params: ErrorParams) => string>
> = {
  hu: {
    gemini_quota: () =>
      "A Gemini (a dalokat válogató MI) elérte a használati keretét. Próbáld újra pár perc múlva; ha nem múlik el, a Google AI Studióban nézd meg a keretet és a számlázást.",
    gemini_overloaded: () =>
      "A Gemini most túlterhelt vagy átmenetileg nem elérhető (a Google oldalán van a hiba). Próbáld újra pár perc múlva.",
    gemini_auth: () =>
      "A Gemini nem fogadja el az API-kulcsot: hiányzik, érvénytelen, vagy gond van a számlázással. Ellenőrizd a szerveren a GEMINI_API_KEY-t.",
    gemini_network: () =>
      "A szerver nem éri el a Geminit (hálózati hiba). Próbáld újra kicsit később.",
    gemini_error: () => "A Gemini hibás vagy üres választ adott. Próbáld újra.",
    youtube_quota: () =>
      "Elfogyott a napi YouTube-keret, és a tartalék keresés sem működik, ezért az új dalokhoz nem lehet videót keresni. A keret magyar idő szerint reggel 9-kor nullázódik.",
    not_enough_songs: () =>
      "Nincs elég lejátszható dal ehhez a beállításhoz. Válassz tágabb évtizedet, kevesebb vagy más műfajt, vagy kevesebb dalt játékosonként.",
    artist_no_songs: (params) =>
      `Nem találtam dalokat ettől az előadótól: ${params?.artist ?? ""}.`,
    artist_too_few_songs: (params) =>
      `${params?.artist ?? "Az előadó"} dalaiból csak ${params?.count ?? 0} lejátszható, ez ${params?.players ?? ""} játékosnak kevés (fejenként legalább 2 kell).`,
    audio_unreadable: () => "A felvétel megsérült. Próbáld újra.",
    speech_to_text_error: () =>
      "A beszédfelismerő most nem elérhető. Próbáld újra kicsit később.",
    game_replaced: () =>
      "Ezt a játékot közben leállították, vagy ezzel a fiókkal egy másik eszközön játszanak.",
    account_not_allowed: () =>
      "Ezzel a Google-fiókkal nem lehet belépni, mert nincs az engedélyezettek között.",
    login_failed: () => "A Google-bejelentkezés nem sikerült. Próbáld újra.",
    too_many_requests: () =>
      "Túl sok kérés érkezett rövid idő alatt. Próbáld újra 10 perc múlva.",
    server_error: () => "Váratlan hiba történt a szerveren.",
    server_unavailable: () =>
      "A szerver most nem elérhető, lehet, hogy éppen újraindul. Próbáld újra egy perc múlva.",
    network: () =>
      "Nincs kapcsolat a szerverrel. Ellenőrizd az internetkapcsolatot.",
  },
  en: {
    gemini_quota: () =>
      "Gemini (the AI that picks the songs) has reached its usage limit. Try again in a few minutes; if it persists, check the quota and billing in Google AI Studio.",
    gemini_overloaded: () =>
      "Gemini is overloaded or temporarily unavailable (a problem on Google's side). Try again in a few minutes.",
    gemini_auth: () =>
      "Gemini does not accept the API key: it is missing, invalid, or there is a billing problem. Check GEMINI_API_KEY on the server.",
    gemini_network: () =>
      "The server cannot reach Gemini (network error). Try again a bit later.",
    gemini_error: () => "Gemini sent an invalid or empty answer. Try again.",
    youtube_quota: () =>
      "The daily YouTube quota is used up and the backup search does not work either, so no videos can be found for new songs. The quota resets at midnight Pacific time.",
    not_enough_songs: () =>
      "There are not enough playable songs for these settings. Choose a wider decade, fewer or other genres, or fewer songs per player.",
    artist_no_songs: (params) =>
      `No songs were found for this artist: ${params?.artist ?? ""}.`,
    artist_too_few_songs: (params) =>
      `Only ${params?.count ?? 0} songs by ${params?.artist ?? "the artist"} are playable, too few for ${params?.players ?? ""} players (at least 2 each).`,
    audio_unreadable: () => "The recording is damaged. Try again.",
    speech_to_text_error: () =>
      "Speech recognition is not available right now. Try again a bit later.",
    game_replaced: () =>
      "This game was ended, or this account is now playing on another device.",
    account_not_allowed: () =>
      "This Google account is not on the list of allowed accounts.",
    login_failed: () => "The Google login failed. Try again.",
    too_many_requests: () =>
      "Too many requests in a short time. Try again in 10 minutes.",
    server_error: () => "An unexpected server error happened.",
    server_unavailable: () =>
      "The server is not available right now, it may be restarting. Try again in a minute.",
    network: () =>
      "There is no connection to the server. Check your internet connection.",
  },
};

export function getErrorCode(error: unknown): ApiErrorCode | null {
  if (error instanceof ApiError) {
    return error.code;
  }

  return error instanceof TypeError ? "network" : null;
}

export function getErrorReason(
  code: ApiErrorCode,
  language: GameLanguage,
  params?: ErrorParams,
): string {
  return errorReasonMessages[language][code](params);
}

export function getErrorMessage(
  error: unknown,
  language: GameLanguage,
): string | null {
  const code = getErrorCode(error);

  return code === null
    ? null
    : getErrorReason(
        code,
        language,
        error instanceof ApiError ? error.params : undefined,
      );
}
