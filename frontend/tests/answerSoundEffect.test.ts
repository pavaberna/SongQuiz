import { describe, expect, it } from "vitest";
import { getAnswerSoundEffect } from "../src/features/gameplay/getAnswerSoundEffect";
import type { SubmitAudioAnswerResponse } from "../src/types/answer";

function response(transcript: string, pointsAwarded: number, perfectMatch = false) {
  return {
    transcript,
    result: { pointsAwarded, judgeResult: { perfectMatch } },
  } as SubmitAudioAnswerResponse;
}

describe("getAnswerSoundEffect", () => {
  it.each([
    [response("", 0), "answer_missing"],
    [response("Queen", 0), "answer_wrong"],
    [response("Queen", 10), "answer_partial"],
    [response("Queen", 20), "answer_correct"],
    [response("Queen", 25, true), "answer_perfect"],
    [response("Toxic", 10, true), "answer_perfect"],
  ])("%j plays %s", (answer, sound) => {
    expect(getAnswerSoundEffect(answer)).toBe(sound);
  });
});
