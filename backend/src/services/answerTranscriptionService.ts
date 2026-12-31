import type { AnswerAudio } from "../types/answer";
import type { GameLanguage } from "../types/language";
import type { UploadedAudioFile } from "../types/speech";
import { AppError } from "../utils/appError";
import { listenToAnswer } from "./answerJudgeService";
import { SPEECH_TO_TEXT_MODEL, transcribeAudio } from "./speechToTextService";

export type TranscribedAnswer = {
  model: string;
  text: string;
};

export async function transcribeAnswer(
  file: UploadedAudioFile,
  audio: AnswerAudio,
  language: GameLanguage,
): Promise<TranscribedAnswer> {
  try {
    return {
      model: SPEECH_TO_TEXT_MODEL,
      text: await transcribeAudio(file, { context: "song_answer", language }),
    };
  } catch (error) {
    if (error instanceof AppError && error.code === "audio_unreadable") {
      throw error;
    }

    console.warn("Speech to text failed, Gemini writes down the answer.", error);

    try {
      const { heardText, model } = await listenToAnswer(audio);

      return { model, text: heardText };
    } catch (listenError) {
      console.warn("Gemini could not write down the answer either.", listenError);
      throw error;
    }
  }
}
