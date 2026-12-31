import { mentionsEveryWord, toSpokenWords } from "../utils/answerWords";

export type PassAnswerKind = "none" | "partial" | "full";

const PASS_PHRASES = [
  "i dont know",
  "dont know",
  "fogalmam sincs",
  "otletem sincs",
  "nem tudom",
  "nemtudom",
  "nemtodon",
  "kihagyom",
  "passz",
  "pass",
  "skip",
].map((phrase) => phrase.split(" "));

const FILLER_WORDS = new Set([
  "a",
  "az",
  "bocs",
  "bocsi",
  "cimet",
  "dal",
  "eloadot",
  "en",
  "ez",
  "ezt",
  "hat",
  "ki",
  "mi",
  "na",
  "sajnos",
  "sorry",
  "szam",
]);

export function detectPassAnswer(rawAnswer: string): PassAnswerKind {
  const words = toSpokenWords(rawAnswer);

  if (words.length === 0) {
    return "none";
  }

  const compactAnswer = words.join("");

  if (
    PASS_PHRASES.some((phrase) =>
      differsByAtMostOneCharacter(compactAnswer, phrase.join("")),
    )
  ) {
    return "full";
  }

  const otherWords = removePassPhrases(words);

  if (otherWords.length === words.length) {
    return "none";
  }

  return otherWords.every((word) => FILLER_WORDS.has(word))
    ? "full"
    : "partial";
}

export function mentionsArtistOrTitle(
  rawAnswer: string,
  song: { artist: string; title: string },
): boolean {
  return (
    mentionsEveryWord(rawAnswer, song.artist) ||
    mentionsEveryWord(rawAnswer, song.title)
  );
}

function removePassPhrases(words: string[]): string[] {
  const otherWords: string[] = [];
  let index = 0;

  while (index < words.length) {
    const phrase = PASS_PHRASES.find((candidate) =>
      candidate.every((word, offset) => words[index + offset] === word),
    );

    if (phrase) {
      index += phrase.length;
    } else {
      otherWords.push(words[index]);
      index++;
    }
  }

  return otherWords;
}

function differsByAtMostOneCharacter(
  firstText: string,
  secondText: string,
): boolean {
  if (Math.abs(firstText.length - secondText.length) > 1) {
    return false;
  }

  if (firstText.length === secondText.length) {
    let differenceCount = 0;

    for (let index = 0; index < firstText.length; index++) {
      if (firstText[index] !== secondText[index]) {
        differenceCount++;
      }

      if (differenceCount > 1) {
        return false;
      }
    }

    return true;
  }

  const shorterText =
    firstText.length < secondText.length ? firstText : secondText;
  const longerText =
    firstText.length < secondText.length ? secondText : firstText;
  let shorterIndex = 0;
  let longerIndex = 0;
  let skippedCharacterCount = 0;

  while (shorterIndex < shorterText.length && longerIndex < longerText.length) {
    if (shorterText[shorterIndex] === longerText[longerIndex]) {
      shorterIndex++;
      longerIndex++;
      continue;
    }

    skippedCharacterCount++;
    longerIndex++;

    if (skippedCharacterCount > 1) {
      return false;
    }
  }

  return true;
}
