const yesWords = new Set([
  "igen",
  "aha",
  "persze",
  "jo",
  "mehet",
  "indulhat",
  "indul",
  "oke",
  "okes",
  "rendben",
  "naná",
  "nana",
  "yes",
  "yeah",
  "yep",
  "sure",
  "ok",
  "okay",
  "go",
  "start",
]);

const noWords = new Set([
  "nem",
  "ne",
  "nemet",
  "masik",
  "mast",
  "no",
  "nope",
  "another",
  "other",
]);

function normalizeWords(transcript: string): string[] {
  return transcript
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
}

/** Spoken yes or no; null when neither is clear. "No" wins over "yes". */
export function parseYesNo(transcript: string): "yes" | "no" | null {
  const words = normalizeWords(transcript);

  if (words.some((word) => noWords.has(word))) {
    return "no";
  }

  if (words.some((word) => yesWords.has(word))) {
    return "yes";
  }

  return null;
}
