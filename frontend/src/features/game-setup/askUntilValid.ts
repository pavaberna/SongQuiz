import type {
  AskUntilValidOptions,
  ValidSetupAnswer,
} from "../../types/gameSetup";
import { askAndTranscribe } from "./askAndTranscribe";
import { createQuestionLimit } from "./questionLimit";
import { saveGameLogEntry } from "../../services/gameLogStore";

export async function askUntilValid<T extends number | string>({
  language,
  onQuestionUnheard,
  onStatusChange,
  parseAnswer,
  signal,
  transcriptionContext,
  voiceLineKey,
}: AskUntilValidOptions<T>): Promise<ValidSetupAnswer<T>> {
  const questionLimit = createQuestionLimit();
  let currentVoiceLineKey: AskUntilValidOptions<T>["voiceLineKey"] =
    voiceLineKey;

  while (true) {
    const transcript = await askAndTranscribe({
      language,
      onQuestionUnheard: (unheardQuestion) =>
        onQuestionUnheard(unheardQuestion === null ? null : voiceLineKey),
      onStatusChange,
      signal,
      transcriptionContext,
      voiceLineKey: currentVoiceLineKey,
    });
    const value = transcript === null ? null : parseAnswer(transcript);

    saveGameLogEntry({
      accepted: value !== null,
      context: transcriptionContext,
      createdAt: new Date().toISOString(),
      kind: "setup_transcript",
      parsedValue: value,
      transcript: transcript ?? "",
    });

    if (transcript === null) {
      questionLimit.countSilent();
      currentVoiceLineKey = voiceLineKey;
      continue;
    }

    if (value !== null) {
      return { transcript, value };
    }

    questionLimit.countUnclear();
    currentVoiceLineKey = "setup_retry";
  }
}
