import {
  containsEveryRequiredWord,
  mentionsEveryWord,
  toSpokenWords,
} from "../utils/answerWords";
import { detectPassAnswer } from "./passAnswerService";

export function isQuotedFromAnswer(
  quote: string,
  playerAnswer: string,
  correctText: string,
): boolean {
  if (mentionsEveryWord(playerAnswer, correctText)) {
    return true;
  }

  const quoteWords = toSpokenWords(quote);

  if (quoteWords.length === 0 || detectPassAnswer(quote) === "full") {
    return false;
  }

  const answerWords = toSpokenWords(playerAnswer);

  return (
    containsEveryRequiredWord(answerWords, quoteWords) ||
    answerWords.join("").includes(quoteWords.join(""))
  );
}
