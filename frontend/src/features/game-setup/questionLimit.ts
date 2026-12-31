import {
  MAX_SILENT_QUESTIONS,
  MAX_UNCLEAR_QUESTIONS,
} from "../../config/waiting";

export class NobodyAnsweredError extends Error {
  constructor() {
    super("Nobody answered the question.");
    this.name = "NobodyAnsweredError";
  }
}

export type QuestionLimit = {
  countSilent: () => void;
  countUnclear: () => void;
};

export function createQuestionLimit(): QuestionLimit {
  let silentQuestions = 0;
  let unclearQuestions = 0;

  return {
    countSilent() {
      silentQuestions++;

      if (silentQuestions >= MAX_SILENT_QUESTIONS) {
        throw new NobodyAnsweredError();
      }
    },
    countUnclear() {
      silentQuestions = 0;
      unclearQuestions++;

      if (unclearQuestions >= MAX_UNCLEAR_QUESTIONS) {
        throw new NobodyAnsweredError();
      }
    },
  };
}
