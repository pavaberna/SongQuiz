import type { GameLanguage } from "../types/language";
import { MicrophoneTimeoutError } from "./microphoneTimeoutError";

export type MicrophoneProblem =
  | "busy"
  | "denied"
  | "missing"
  | "timeout"
  | "unsupported";

export class MicrophoneUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MicrophoneUnsupportedError";
  }
}

const problemByErrorName: Record<string, MicrophoneProblem> = {
  NotAllowedError: "denied",
  NotFoundError: "missing",
  NotReadableError: "busy",
  OverconstrainedError: "missing",
  SecurityError: "denied",
};

const messages: Record<GameLanguage, Record<MicrophoneProblem, string>> = {
  hu: {
    busy: "A mikrofont most egy másik alkalmazás használja. Zárd be azt, vagy fejezd be a hívást.",
    denied:
      "A mikrofon nincs engedélyezve ennek az oldalnak. Engedélyezd a böngésző beállításaiban.",
    missing: "Nem találok mikrofont ezen az eszközön.",
    timeout:
      "A mikrofon nem indult el. Ha a böngésző engedélyt kér, koppints az Engedélyezés gombra.",
    unsupported:
      "Ez a böngésző nem tud hangot felvenni. Nyisd meg az oldalt Safariban vagy Chrome-ban.",
  },
  en: {
    busy: "Another app is using the microphone. Close it or end the call.",
    denied:
      "This page is not allowed to use the microphone. Allow it in the browser settings.",
    missing: "No microphone was found on this device.",
    timeout:
      "The microphone did not start. If the browser asks for permission, tap Allow.",
    unsupported:
      "This browser cannot record sound. Open the page in Safari or Chrome.",
  },
};

export function getMicrophoneProblem(error: unknown): MicrophoneProblem | null {
  if (error instanceof MicrophoneUnsupportedError) {
    return "unsupported";
  }

  if (error instanceof MicrophoneTimeoutError) {
    return "timeout";
  }

  return error instanceof Error
    ? (problemByErrorName[error.name] ?? null)
    : null;
}

export function getMicrophoneProblemMessage(
  problem: MicrophoneProblem,
  language: GameLanguage,
): string {
  return messages[language][problem];
}
