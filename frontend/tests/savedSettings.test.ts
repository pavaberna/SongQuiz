import { beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_GAME_SETTINGS } from "../src/config/gameSettings";
import {
  readSavedLanguage,
  readSavedSettings,
  saveLanguage,
  saveSettings,
} from "../src/utils/savedSettings";

const stored = new Map<string, string>();

beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});

it("gives back the saved settings and language", () => {
  const settings = {
    ...DEFAULT_GAME_SETTINGS,
    gameMode: "artist" as const,
    playAnswerSoundEffects: false,
    songsPerPlayer: 8,
  };

  saveSettings(settings);
  saveLanguage("en");

  expect(readSavedSettings()).toEqual(settings);
  expect(readSavedLanguage()).toBe("en");
});

it("starts with the defaults on a new device", () => {
  expect(readSavedSettings()).toEqual(DEFAULT_GAME_SETTINGS);
  expect(readSavedLanguage()).toBe("hu");
});

it("replaces only the invalid values", () => {
  stored.set(
    "songquiz:settings",
    JSON.stringify({ gameMode: "old", playRules: true, songsPerPlayer: 99 }),
  );

  expect(readSavedSettings()).toEqual({
    ...DEFAULT_GAME_SETTINGS,
    playRules: true,
  });
});

it("works when the browser blocks or damages the storage", () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  stored.set("songquiz:settings", "{broken");
  expect(readSavedSettings()).toEqual(DEFAULT_GAME_SETTINGS);

  const blocked = () => {
    throw new Error("blocked");
  };

  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  expect(readSavedSettings()).toEqual(DEFAULT_GAME_SETTINGS);
  expect(() => saveSettings(DEFAULT_GAME_SETTINGS)).not.toThrow();
});
