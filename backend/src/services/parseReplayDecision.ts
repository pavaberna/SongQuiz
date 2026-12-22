export type ParsedReplayDecision = "replay" | "end" | null;

/**
 * Normalizes a spoken answer into comparable tokens:
 * lowercase, no accents, no punctuation, and repeated letters collapsed
 * ("Igeeen!" -> "igen", "Nééém..." -> "nem", "Naná" -> "nana").
 */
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

// Words are written in normalized form (no accents, no doubled letters).

/** Clear "yes" answers. */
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

/** Words that mean "yes" only when no negation is present ("nem szeretnénk"). */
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
    // "Igen... nem" is ambiguous: ask again instead of guessing.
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
