export function normalizeAnswerWords(text: string): string[] {
  const punctuationMarks = [
    ".",
    ",",
    ":",
    ";",
    "!",
    "?",
    "-",
    "_",
    "/",
    "\\",
    "(",
    ")",
    "[",
    "]",
    "{",
    "}",
    "&",
  ];

  let normalizedText = removeDiacritics(text.trim().toLowerCase());

  for (const mark of punctuationMarks) {
    normalizedText = normalizedText.replaceAll(mark, " ");
  }

  return normalizedText.split(" ").filter(Boolean);
}

export function containsEveryRequiredWord(
  spokenWords: string[],
  requiredWords: string[],
): boolean {
  const remainingSpokenWords = [...spokenWords];

  for (const requiredWord of requiredWords) {
    const matchingWordIndex = remainingSpokenWords.indexOf(requiredWord);

    if (matchingWordIndex === -1) {
      return false;
    }

    remainingSpokenWords.splice(matchingWordIndex, 1);
  }

  return true;
}

export function toSpokenWords(text: string): string[] {
  return normalizeAnswerWords(text.replace(/['’"„“”]/g, ""));
}

export function mentionsEveryWord(answer: string, text: string): boolean {
  const requiredWords = toSpokenWords(text);

  return (
    requiredWords.length > 0 &&
    containsEveryRequiredWord(toSpokenWords(answer), requiredWords)
  );
}

function removeDiacritics(text: string): string {
  let result = "";

  for (const character of text.normalize("NFD")) {
    const characterCode = character.charCodeAt(0);
    const isCombiningMark = characterCode >= 0x0300 && characterCode <= 0x036f;

    if (!isCombiningMark) {
      result += character;
    }
  }

  return result;
}
