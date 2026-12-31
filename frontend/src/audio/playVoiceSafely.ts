export function isCancelledError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === "Audio recording was cancelled." ||
      error.name === "AbortError")
  );
}

export async function playVoiceSafely(
  playVoice: () => Promise<void>,
): Promise<boolean> {
  try {
    await playVoice();
    return true;
  } catch (error) {
    if (isCancelledError(error)) {
      throw error;
    }

    console.error("A voice line could not be played.", error);
    return false;
  }
}
