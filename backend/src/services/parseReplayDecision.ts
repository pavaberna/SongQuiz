export type ParsedReplayDecision = "replay" | "end" | null;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean)
    .map((token) => token.replace(/(\p{L})\1+/gu, "$1"));
}

const strongPositiveWords = new Set([
  "igen",
  "ige",
  "igenis",
  "persze",
  "nana",
  "aha",
  "aham",
  "ja",
  "jaja",
  "yes",
  "yeah",
  "yep",
  "yup",
  "sure",
]);

const weakPositiveWords = new Set([
  "jo",
  "oke",
  "okes",
  "ok",
  "okay",
  "mehet",
  "menjen",
  "naja",
  "szeretnenk",
  "szeretnek",
  "szeretnem",
  "kerunk",
  "kerek",
  "meg",
  "megegy",
  "megegyet",
  "ujra",
  "uj",
  "again",
  "another",
  "play",
]);

const negativeWords = new Set([
  "nem",
  "ne",
  "nemnem",
  "eleg",
  "vege",
  "stop",
  "no",
  "nope",
  "nah",
  "enough",
  "done",
]);

export function parseReplayDecision(rawAnswer: string): ParsedReplayDecision {
  const tokens = tokenize(rawAnswer);

  const hasStrongPositive = tokens.some((token) => strongPositiveWords.has(token));
  const hasWeakPositive = tokens.some((token) => weakPositiveWords.has(token));
  const hasNegative = tokens.some((token) => negativeWords.has(token));

  if (hasStrongPositive && hasNegative) {
    return null;
  }

  if (hasNegative) {
    return "end";
  }

  if (hasStrongPositive || hasWeakPositive) {
    return "replay";
  }

  return null;
}
