import { getCoreTitle } from "./trackIdentity";

export type SoundMatch = "none" | "partial" | "full";

const PARTIAL_SIMILARITY = 0.5;
const FULL_SIMILARITY = 0.6;
const WHOLE_TITLE_SIMILARITY = 0.7;
const MAX_ACRONYM_LETTERS = 6;
const VERSION_LABEL = /\s+(?:radio\s+edit|rmx|remix|version)\s*$/i;
const SINGLE_WORD_WEIGHT = 0.9;
const MIN_FUZZY_WORD_LENGTH = 4;
const MIN_CONSONANTS = 3;
const MAX_WINDOW_WORDS = 8;
const ARTIST_SEPARATOR =
  /,|&|\/|\+|\b(?:feat|ft|featuring|vs|with|x|and|és)\b\.?/iu;

const SOUND_RULES: [RegExp, string][] = [
  [/dzs/g, "j"],
  [/sch|sh|sz|ss/g, "s"],
  [/tch|cs|ch/g, "c"],
  [/zs/g, "s"],
  [/ph/g, "f"],
  [/th/g, "t"],
  [/ck|q/g, "k"],
  [/x/g, "ks"],
  [/gy/g, "d"],
  [/ny/g, "n"],
  [/ly/g, "j"],
  [/wh|w/g, "v"],
  [/c(?=[eiy])/g, "s"],
  [/z/g, "s"],
  [/[yj]/g, "i"],
  [/ou|oo|ow/g, "u"],
  [/ee|ea/g, "i"],
  [/h/g, ""],
  [/c/g, "k"],
  [/b/g, "p"],
  [/d/g, "t"],
  [/g/g, "k"],
  [/v/g, "f"],
];

function getSpokenWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/['’"„“”]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function isAcronym(text: string): boolean {
  const words = text.match(/\p{L}+/gu) ?? [];

  return (
    words.length > 0 &&
    words.join("").length <= MAX_ACRONYM_LETTERS &&
    words.every((word) => word === word.toUpperCase())
  );
}

function toSounds(text: string): string {
  return SOUND_RULES.reduce(
    (sounds, [pattern, replacement]) => sounds.replace(pattern, replacement),
    text,
  ).replace(/(.)\1+/g, "$1");
}

function getEditDistance(first: string, second: string): number {
  let previousRow = Array.from({ length: second.length + 1 }, (_, i) => i);

  for (let i = 1; i <= first.length; i++) {
    const row = [i];

    for (let j = 1; j <= second.length; j++) {
      row[j] = Math.min(
        previousRow[j] + 1,
        row[j - 1] + 1,
        previousRow[j - 1] + (first[i - 1] === second[j - 1] ? 0 : 1),
      );
    }

    previousRow = row;
  }

  return previousRow[second.length];
}

function getSimilarity(first: string, second: string): number {
  const longerLength = Math.max(first.length, second.length);

  return longerLength === 0
    ? 0
    : 1 - getEditDistance(first, second) / longerLength;
}

function getSoundSimilarity(first: string, second: string): number {
  const firstSounds = toSounds(first);
  const secondSounds = toSounds(second);

  if (firstSounds === "" || secondSounds === "") {
    return 0;
  }

  const similarity = getSimilarity(firstSounds, secondSounds);
  const [firstConsonants, secondConsonants] = [firstSounds, secondSounds].map(
    (sounds) => sounds.replace(/[aeiou]/g, "").replace(/(.)\1+/g, "$1"),
  );

  return Math.min(firstConsonants.length, secondConsonants.length) <
    MIN_CONSONANTS
    ? similarity
    : Math.max(
        similarity,
        (similarity + getSimilarity(firstConsonants, secondConsonants)) / 2,
      );
}

function getBestSimilarity(answerWords: string[], target: string): number {
  let best = 0;

  for (let start = 0; start < answerWords.length; start++) {
    for (
      let end = start + 1;
      end <= answerWords.length && end - start <= MAX_WINDOW_WORDS;
      end++
    ) {
      best = Math.max(
        best,
        getSoundSimilarity(answerWords.slice(start, end).join(""), target),
      );
    }
  }

  return best;
}

function getComparableTargets(variants: string[]): string[][] | null {
  const targets = variants
    .map(getSpokenWords)
    .filter((targetWords) => targetWords.length > 0);

  return targets.length === 0 ||
    variants.some(isAcronym) ||
    targets.some((targetWords) => /[^a-z]/.test(targetWords.join("")))
    ? null
    : targets;
}

function getTargetSimilarity(
  answerWords: string[],
  targets: string[][],
): number {
  return Math.max(
    ...targets.map((targetWords) =>
      getBestSimilarity(answerWords, targetWords.join("")),
    ),
  );
}

function compareSounds(answer: string, variants: string[]): SoundMatch {
  const answerWords = getSpokenWords(answer);
  const targets = getComparableTargets(variants);

  if (targets === null) {
    return "full";
  }

  const similarity = getTargetSimilarity(answerWords, targets);

  if (similarity >= FULL_SIMILARITY) {
    return "full";
  }

  const sharesWord = targets
    .flat()
    .some((targetWord) =>
      targetWord.length < MIN_FUZZY_WORD_LENGTH
        ? answerWords.some((word) => toSounds(word) === toSounds(targetWord))
        : getBestSimilarity(answerWords, targetWord) * SINGLE_WORD_WEIGHT >=
          PARTIAL_SIMILARITY,
    );

  return similarity >= PARTIAL_SIMILARITY || sharesWord ? "partial" : "none";
}

export function soundsLikeArtist(answer: string, artist: string): SoundMatch {
  return compareSounds(answer, [artist, ...artist.split(ARTIST_SEPARATOR)]);
}

export function soundsLikeTitle(answer: string, title: string): SoundMatch {
  return compareSounds(answer, [title, getCoreTitle(title)]);
}

export function saysWholeTitle(answer: string, title: string): boolean | null {
  const targets = getComparableTargets([
    title,
    getCoreTitle(title),
    title.replace(VERSION_LABEL, ""),
  ]);

  return targets === null
    ? null
    : getTargetSimilarity(getSpokenWords(answer), targets) >=
        WHOLE_TITLE_SIMILARITY;
}
