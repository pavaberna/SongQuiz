import { Settings } from "lucide-react";
import { useState } from "react";

import {
  MAX_SONGS_PER_PLAYER,
  MIN_SONGS_PER_PLAYER,
} from "../../config/gameSettings";
import type { GameLanguage } from "../../types/language";
import type {
  Difficulty,
  GameSettings,
  HungarianSongMode,
} from "../../types/settings";

type SettingsMenuProps = {
  disabled?: boolean;
  isAdmin?: boolean;
  language: GameLanguage;
  onChange: (settings: GameSettings) => void;
  settings: GameSettings;
};

const textByLanguage = {
  hu: {
    adminPage: "Admin oldal",
    difficulty: "Nehézség",
    easy: "Könnyű",
    foreignOnly: "Kikapcsolva",
    hard: "Nehéz",
    hungarianOnly: "Mind",
    manualSetup: "Indítás gombokkal (hang nélkül)",
    medium: "Közepes",
    mixed: "Vegyes",
    musicOrigin: "Magyar zenék",
    playAnswerSoundEffects: "Válaszeffektek",
    playRules: "Játékszabályok felolvasása",
    settings: "Beállítások",
    songsPerPlayer: "Dalok játékosonként",
  },
  en: {
    adminPage: "Admin page",
    difficulty: "Difficulty",
    easy: "Easy",
    foreignOnly: "Off",
    hard: "Hard",
    hungarianOnly: "All",
    manualSetup: "Start with buttons (no voice)",
    medium: "Medium",
    mixed: "Mixed",
    musicOrigin: "Hungarian songs",
    playAnswerSoundEffects: "Answer sound effects",
    playRules: "Read the game rules",
    settings: "Settings",
    songsPerPlayer: "Songs per player",
  },
};

type Option<T extends string> = { label: string; value: T };

type OptionButtonsProps<T extends string> = {
  columns: string;
  onSelect: (value: T) => void;
  options: Option<T>[];
  selected: T;
};

function OptionButtons<T extends string>({
  columns,
  onSelect,
  options,
  selected,
}: OptionButtonsProps<T>) {
  return (
    <div
      className={`grid gap-1 rounded-control border border-neutral-800 bg-black p-1 ${columns}`}
    >
      {options.map((option) => (
        <button
          aria-pressed={option.value === selected}
          className={`min-h-9 min-w-0 rounded-control px-1 py-2 text-[0.6875rem] font-bold leading-tight transition-colors sm:px-2 sm:text-xs ${
            option.value === selected
              ? "bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white shadow-[0_0_14px_rgba(217,70,239,0.28)]"
              : "text-neutral-400 hover:bg-neutral-900 hover:text-white"
          }`}
          key={option.value}
          onClick={() => onSelect(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsMenu({
  disabled = false,
  isAdmin = false,
  language,
  onChange,
  settings,
}: SettingsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const text = textByLanguage[language];

  const difficultyOptions: Option<Difficulty>[] = [
    { label: text.easy, value: "easy" },
    { label: text.medium, value: "medium" },
    { label: text.hard, value: "hard" },
    { label: text.mixed, value: "mixed" },
  ];
  const songModeOptions: Option<HungarianSongMode>[] = [
    { label: text.hungarianOnly, value: "hungarian_only" },
    { label: text.mixed, value: "mixed" },
    { label: text.foreignOnly, value: "foreign_only" },
  ];

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setIsOpen(false);
        }
      }}
    >
      <button
        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-neutral-800 bg-neutral-950/80 text-neutral-200 shadow-inner transition-colors hover:border-fuchsia-400/60 hover:text-fuchsia-200 focus:border-fuchsia-400 focus:outline-none focus:ring-2 focus:ring-fuchsia-400/20 disabled:cursor-not-allowed disabled:opacity-40"
        disabled={disabled}
        onClick={() => {
          setIsOpen((currentValue) => !currentValue);
        }}
        title={text.settings}
        type="button"
      >
        <Settings className="h-5 w-5" />
      </button>

      {isOpen && !disabled && (
        <div className="fixed left-4 right-4 top-20 z-30 max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain rounded-panel border border-fuchsia-400/30 bg-neutral-950/95 p-4 text-left shadow-[0_0_32px_rgba(217,70,239,0.2)] backdrop-blur-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[min(22rem,calc(100vw-2.5rem))] sm:max-h-[calc(100dvh-8rem)]">
          <h2 className="text-base font-black text-white">{text.settings}</h2>

          <div className="mt-3 border-t border-neutral-800 pt-3">
            <p className="mb-2 text-sm font-bold text-neutral-200">
              {text.musicOrigin}
            </p>

            <OptionButtons
              columns="grid-cols-3"
              onSelect={(hungarianSongMode) =>
                onChange({ ...settings, hungarianSongMode })
              }
              options={songModeOptions}
              selected={settings.hungarianSongMode}
            />
          </div>

          <div className="mt-3 border-t border-neutral-800 pt-3">
            <p className="mb-2 text-sm font-bold text-neutral-200">
              {text.difficulty}
            </p>

            <OptionButtons
              columns="grid-cols-4"
              onSelect={(difficulty) => onChange({ ...settings, difficulty })}
              options={difficultyOptions}
              selected={settings.difficulty}
            />
          </div>

          <div className="mt-3 border-t border-neutral-800 pt-3">
            <div className="mb-2 flex items-center justify-between gap-4">
              <label
                className="text-sm font-bold text-neutral-200"
                htmlFor="songs-per-player"
              >
                {text.songsPerPlayer}
              </label>
              <span className="min-w-9 rounded-control bg-cyan-500/15 px-2 py-1 text-center text-sm font-black text-cyan-200">
                {settings.songsPerPlayer}
              </span>
            </div>

            <input
              className="w-full cursor-pointer accent-fuchsia-500"
              id="songs-per-player"
              max={MAX_SONGS_PER_PLAYER}
              min={MIN_SONGS_PER_PLAYER}
              onChange={(event) =>
                onChange({
                  ...settings,
                  songsPerPlayer: Number(event.target.value),
                })
              }
              type="range"
              value={settings.songsPerPlayer}
            />

            <div className="mt-1 flex justify-between text-xs font-semibold text-neutral-500">
              <span>{MIN_SONGS_PER_PLAYER}</span>
              <span>{MAX_SONGS_PER_PLAYER}</span>
            </div>
          </div>

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-4 border-t border-neutral-800 pt-3 text-sm font-bold text-neutral-200">
            <span>{text.manualSetup}</span>
            <input
              checked={settings.manualSetup}
              className="h-5 w-5 shrink-0 cursor-pointer accent-fuchsia-500"
              onChange={(event) =>
                onChange({
                  ...settings,
                  manualSetup: event.target.checked,
                })
              }
              type="checkbox"
            />
          </label>

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-4 border-t border-neutral-800 pt-3 text-sm font-bold text-neutral-200">
            <span>{text.playRules}</span>
            <input
              checked={settings.playRules}
              className="h-5 w-5 shrink-0 cursor-pointer accent-fuchsia-500"
              onChange={(event) =>
                onChange({
                  ...settings,
                  playRules: event.target.checked,
                })
              }
              type="checkbox"
            />
          </label>

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-4 border-t border-neutral-800 pt-3 text-sm font-bold text-neutral-200">
            <span>{text.playAnswerSoundEffects}</span>
            <input
              checked={settings.playAnswerSoundEffects}
              className="h-5 w-5 shrink-0 cursor-pointer accent-fuchsia-500"
              onChange={(event) =>
                onChange({
                  ...settings,
                  playAnswerSoundEffects: event.target.checked,
                })
              }
              type="checkbox"
            />
          </label>

          {isAdmin && (
            <a
              className="mt-3 block border-t border-neutral-800 pt-3 text-sm font-bold text-cyan-200 transition-colors hover:text-white"
              href="/admin"
            >
              {text.adminPage}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
