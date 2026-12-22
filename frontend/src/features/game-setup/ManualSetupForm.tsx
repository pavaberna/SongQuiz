import { useState } from "react";
import type { FormEvent } from "react";

import type { GameMode } from "../../types/settings";
import type { GameLanguage } from "../../types/language";
import type { ManualSetupValues } from "../../types/gameSetup";
import { parseMusicPeriod } from "./parseMusicPeriod";

const MIN_PLAYERS = 1;
const MAX_PLAYERS = 10;

const popularDecades = ["1970", "1980", "1990", "2000", "2010", "2020"];

const popularGenres = {
  hu: [
    "Pop",
    "Dance",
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
    artistLabel: "Előadó",
    artistPlaceholder: "Pl. Bëlga, Queen, Azahriah",
    anyGenre: "Mindegy",
    decadeHint: "Évtized vagy év, pl. 90 vagy 1995",
    decadeInvalid: "Adj meg érvényes évtizedet, pl. 90, 2000 vagy 1995.",
    decadeLabel: "Évtized",
    genreLabel: "Műfaj",
    genreHint:
      "Legfeljebb 3 műfaj jelölhető ki: ilyenkor minden dal mindegyikbe beletartozik.",
    genreTooMany: "Legfeljebb 3 műfajt adj meg.",
    genrePlaceholder: "Írd be a műfajt, vagy válassz alul",
    playersLabel: "Játékosok száma",
    start: "Indítás",
  },
  en: {
    anyDecade: "Mixed",
    artistLabel: "Artist",
    artistPlaceholder: "E.g. Queen, Dua Lipa, Daft Punk",
    anyGenre: "Any",
    decadeHint: "Decade or year, e.g. 90 or 1995",
    decadeInvalid: "Enter a valid decade, e.g. 90, 2000 or 1995.",
    decadeLabel: "Decade",
    genreLabel: "Genre",
    genreHint:
      "You can pick up to 3 genres: every song then belongs to all of them.",
    genreTooMany: "Enter at most 3 genres.",
    genrePlaceholder: "Type a genre or pick one below",
    playersLabel: "Players",
    start: "Start",
  },
};

type ManualSetupFormProps = {
  disabled: boolean;
  mode: GameMode;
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

const GENRE_SEPARATOR = ", ";
/** More genres at once leave too few songs, since every song must match all of them. */
const MAX_GENRES = 3;

function splitGenres(value: string): string[] {
  return value
    .split(",")
    .map((genre) => genre.trim())
    .filter(Boolean);
}

function hasGenre(value: string, genre: string): boolean {
  return splitGenres(value).some(
    (selectedGenre) => selectedGenre.toLowerCase() === genre.toLowerCase(),
  );
}

/** Adds or removes one genre; "any genre" never mixes with real genres. */
function toggleGenre(value: string, genre: string, anyGenre: string): string {
  if (genre === anyGenre) {
    return hasGenre(value, anyGenre) ? "" : anyGenre;
  }

  const genres = splitGenres(value).filter(
    (selectedGenre) => selectedGenre.toLowerCase() !== anyGenre.toLowerCase(),
  );
  const nextGenres = hasGenre(value, genre)
    ? genres.filter(
        (selectedGenre) => selectedGenre.toLowerCase() !== genre.toLowerCase(),
      )
    : genres.length < MAX_GENRES
      ? [...genres, genre]
      : genres;

  return nextGenres.join(GENRE_SEPARATOR);
}

export function ManualSetupForm({
  disabled,
  mode,
  initialPlayers = null,
  language,
  onSubmit,
}: ManualSetupFormProps) {
  const text = textByLanguage[language];
  const [players, setPlayers] = useState(String(initialPlayers ?? 2));
  const [decade, setDecade] = useState("");
  const [genre, setGenre] = useState("");
  const [decadeError, setDecadeError] = useState(false);
  const [artist, setArtist] = useState("");
  const isArtistMode = mode === "artist";

  const playerCount = Number(players);
  const isPlayerCountValid =
    Number.isInteger(playerCount) &&
    playerCount >= MIN_PLAYERS &&
    playerCount <= MAX_PLAYERS;
  const genreCount = splitGenres(genre).length;
  const hasTooManyGenres = genreCount > MAX_GENRES;
  const canSubmit =
    isPlayerCountValid &&
    !disabled &&
    (isArtistMode
      ? artist.trim() !== ""
      : genreCount > 0 && !hasTooManyGenres);
  const genreLimitReached =
    genreCount >= MAX_GENRES && !hasGenre(genre, text.anyGenre);

  function changeDecade(value: string): void {
    setDecade(value);
    setDecadeError(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    if (isArtistMode) {
      onSubmit({
        artist: artist.trim(),
        decade: "mixed",
        genre: "",
        players: playerCount,
      });
      return;
    }

    const parsedDecade =
      decade.trim() === ""
        ? "mixed"
        : parseMusicPeriod(decade, { typed: true });

    if (parsedDecade === null) {
      setDecadeError(true);
      return;
    }

    onSubmit({
      decade: parsedDecade,
      genre: splitGenres(genre).join(GENRE_SEPARATOR),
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

      {isArtistMode ? (
        <div>
          <label
            className="mb-2 block text-sm font-bold text-neutral-200"
            htmlFor="manual-artist"
          >
            {text.artistLabel}
          </label>
          <input
            className={inputClassName}
            id="manual-artist"
            onChange={(event) => setArtist(event.target.value)}
            placeholder={text.artistPlaceholder}
            type="text"
            value={artist}
          />
        </div>
      ) : (
      <>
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
              aria-pressed={hasGenre(genre, popularGenre)}
              className={`${chipClassName(hasGenre(genre, popularGenre))} disabled:cursor-not-allowed disabled:opacity-40`}
              disabled={genreLimitReached && !hasGenre(genre, popularGenre)}
              key={popularGenre}
              onClick={() =>
                setGenre(toggleGenre(genre, popularGenre, text.anyGenre))
              }
              type="button"
            >
              {popularGenre}
            </button>
          ))}
          <button
            aria-pressed={hasGenre(genre, text.anyGenre)}
            className={chipClassName(hasGenre(genre, text.anyGenre))}
            onClick={() =>
              setGenre(toggleGenre(genre, text.anyGenre, text.anyGenre))
            }
            type="button"
          >
            {text.anyGenre}
          </button>
        </div>
        {hasTooManyGenres ? (
          <p className="mt-2 text-xs font-semibold text-rose-300">
            {text.genreTooMany}
          </p>
        ) : (
          <p className="mt-2 text-xs text-neutral-500">{text.genreHint}</p>
        )}
      </div>
      </>
      )}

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
