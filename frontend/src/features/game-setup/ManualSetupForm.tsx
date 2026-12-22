import { useState } from "react";
import type { FormEvent } from "react";

import type { GameLanguage } from "../../types/language";
import type { ManualSetupValues } from "../../types/gameSetup";
import { parseMusicPeriod } from "./parseMusicPeriod";

const MIN_PLAYERS = 1;
const MAX_PLAYERS = 10;

const popularDecades = ["1970", "1980", "1990", "2000", "2010", "2020"];

const popularGenres = {
  hu: [
    "Pop",
    "Rock",
    "Hiphop",
    "Rap",
    "Elektronikus",
    "Diszkó",
    "Metal",
    "Jazz",
    "Country",
    "R&B",
    "Indie",
    "Mulatós",
  ],
  en: [
    "Pop",
    "Rock",
    "Hip-hop",
    "Rap",
    "Electronic",
    "Disco",
    "Metal",
    "Jazz",
    "Country",
    "R&B",
    "Indie",
    "Dance",
  ],
};

const textByLanguage = {
  hu: {
    anyDecade: "Vegyes",
    anyGenre: "Mindegy",
    decadeHint: "Évtized vagy év, pl. 90 vagy 1995",
    decadeInvalid: "Adj meg érvényes évtizedet, pl. 90, 2000 vagy 1995.",
    decadeLabel: "Évtized",
    genreLabel: "Műfaj",
    genrePlaceholder: "Írd be a műfajt, vagy válassz alul",
    playersLabel: "Játékosok száma",
    start: "Indítás",
  },
  en: {
    anyDecade: "Mixed",
    anyGenre: "Any",
    decadeHint: "Decade or year, e.g. 90 or 1995",
    decadeInvalid: "Enter a valid decade, e.g. 90, 2000 or 1995.",
    decadeLabel: "Decade",
    genreLabel: "Genre",
    genrePlaceholder: "Type a genre or pick one below",
    playersLabel: "Players",
    start: "Start",
  },
};

type ManualSetupFormProps = {
  disabled: boolean;
  initialPlayers?: number | null;
  language: GameLanguage;
  onSubmit: (values: ManualSetupValues) => void;
};

const inputClassName =
  "h-12 w-full rounded-control border border-neutral-700 bg-black px-4 text-base font-semibold text-white outline-none transition-colors placeholder:text-neutral-600 focus:border-fuchsia-400";

function chipClassName(isSelected: boolean): string {
  return `cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
    isSelected
      ? "border-fuchsia-400 bg-fuchsia-600/30 text-white"
      : "border-neutral-700 bg-neutral-950 text-neutral-300 hover:border-fuchsia-400/60 hover:text-white"
  }`;
}

export function ManualSetupForm({
  disabled,
  initialPlayers = null,
  language,
  onSubmit,
}: ManualSetupFormProps) {
  const text = textByLanguage[language];
  const [players, setPlayers] = useState(String(initialPlayers ?? 2));
  const [decade, setDecade] = useState("");
  const [genre, setGenre] = useState("");
  const [decadeError, setDecadeError] = useState(false);

  const playerCount = Number(players);
  const isPlayerCountValid =
    Number.isInteger(playerCount) &&
    playerCount >= MIN_PLAYERS &&
    playerCount <= MAX_PLAYERS;
  const canSubmit = isPlayerCountValid && genre.trim() !== "" && !disabled;

  function changeDecade(value: string): void {
    setDecade(value);
    setDecadeError(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    const parsedDecade =
      decade.trim() === "" ? "mixed" : parseMusicPeriod(decade);

    if (parsedDecade === null) {
      setDecadeError(true);
      return;
    }

    onSubmit({
      decade: parsedDecade,
      genre: genre.trim(),
      players: playerCount,
    });
  }

  return (
    <form
      className="w-full max-w-[480px] space-y-5 rounded-panel border border-neutral-800/90 bg-neutral-950/70 p-5 text-left shadow-2xl backdrop-blur"
      onSubmit={handleSubmit}
    >
      <div>
        <label
          className="mb-2 block text-sm font-bold text-neutral-200"
          htmlFor="manual-players"
        >
          {text.playersLabel}
        </label>
        <input
          className={inputClassName}
          id="manual-players"
          inputMode="numeric"
          max={MAX_PLAYERS}
          min={MIN_PLAYERS}
          onChange={(event) => setPlayers(event.target.value)}
          type="number"
          value={players}
        />
      </div>

      <div>
        <label
          className="mb-2 block text-sm font-bold text-neutral-200"
          htmlFor="manual-decade"
        >
          {text.decadeLabel}
        </label>
        <input
          className={inputClassName}
          id="manual-decade"
          inputMode="numeric"
          onChange={(event) => changeDecade(event.target.value)}
          placeholder={text.decadeHint}
          type="number"
          value={decade}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          {popularDecades.map((value) => (
            <button
              className={chipClassName(decade === value)}
              key={value}
              onClick={() => changeDecade(value)}
              type="button"
            >
              {value}s
            </button>
          ))}
          <button
            className={chipClassName(decade === "")}
            onClick={() => changeDecade("")}
            type="button"
          >
            {text.anyDecade}
          </button>
        </div>
        {decadeError && (
          <p className="mt-2 text-xs font-semibold text-rose-300">
            {text.decadeInvalid}
          </p>
        )}
      </div>

      <div>
        <label
          className="mb-2 block text-sm font-bold text-neutral-200"
          htmlFor="manual-genre"
        >
          {text.genreLabel}
        </label>
        <input
          className={inputClassName}
          id="manual-genre"
          onChange={(event) => setGenre(event.target.value)}
          placeholder={text.genrePlaceholder}
          type="text"
          value={genre}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          {popularGenres[language].map((popularGenre) => (
            <button
              className={chipClassName(genre === popularGenre)}
              key={popularGenre}
              onClick={() => setGenre(popularGenre)}
              type="button"
            >
              {popularGenre}
            </button>
          ))}
          <button
            className={chipClassName(genre === text.anyGenre)}
            onClick={() => setGenre(text.anyGenre)}
            type="button"
          >
            {text.anyGenre}
          </button>
        </div>
      </div>

      <button
        className="h-12 w-full cursor-pointer rounded-control bg-gradient-to-r from-fuchsia-600 to-purple-600 text-base font-extrabold uppercase tracking-wider text-white shadow-[0_0_18px_rgba(217,70,239,0.3)] transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        disabled={!canSubmit}
        type="submit"
      >
        {text.start}
      </button>
    </form>
  );
}
