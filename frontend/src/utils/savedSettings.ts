import {
  DEFAULT_GAME_SETTINGS,
  MAX_SONGS_PER_PLAYER,
  MIN_SONGS_PER_PLAYER,
} from "../config/gameSettings";
import type { GameLanguage } from "../types/language";
import type { GameSettings } from "../types/settings";

const SETTINGS_KEY = "songquiz:settings";
const LANGUAGE_KEY = "songquiz:language";

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("The settings could not be saved on this device.", error);
  }
}

function oneOf<T>(value: unknown, allowedValues: readonly T[], fallback: T): T {
  return allowedValues.find((allowedValue) => allowedValue === value) ?? fallback;
}

function readSongsPerPlayer(value: unknown): number {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_SONGS_PER_PLAYER &&
    value <= MAX_SONGS_PER_PLAYER
    ? value
    : DEFAULT_GAME_SETTINGS.songsPerPlayer;
}

export function readSavedSettings(): GameSettings {
  const saved = (read(SETTINGS_KEY) ?? {}) as Partial<
    Record<keyof GameSettings, unknown>
  >;
  const defaults = DEFAULT_GAME_SETTINGS;
  const booleans = [true, false] as const;

  return {
    difficulty: oneOf(
      saved.difficulty,
      ["easy", "medium", "hard", "mixed"],
      defaults.difficulty,
    ),
    gameMode: oneOf(saved.gameMode, ["classic", "artist"], defaults.gameMode),
    hungarianSongMode: oneOf(
      saved.hungarianSongMode,
      ["hungarian_only", "mixed", "foreign_only"],
      defaults.hungarianSongMode,
    ),
    manualSetup: oneOf(saved.manualSetup, booleans, defaults.manualSetup),
    playAnswerSoundEffects: oneOf(
      saved.playAnswerSoundEffects,
      booleans,
      defaults.playAnswerSoundEffects,
    ),
    playRules: oneOf(saved.playRules, booleans, defaults.playRules),
    songsPerPlayer: readSongsPerPlayer(saved.songsPerPlayer),
  };
}

export function saveSettings(settings: GameSettings): void {
  save(SETTINGS_KEY, settings);
}

export function readSavedLanguage(): GameLanguage {
  return oneOf<GameLanguage>(read(LANGUAGE_KEY), ["hu", "en"], "hu");
}

export function saveLanguage(language: GameLanguage): void {
  save(LANGUAGE_KEY, language);
}
