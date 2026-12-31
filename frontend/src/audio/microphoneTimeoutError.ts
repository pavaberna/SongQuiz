export class MicrophoneTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`The microphone did not open in ${timeoutMs} ms.`);
    this.name = "MicrophoneTimeoutError";
  }
}
