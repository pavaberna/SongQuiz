import { ApiError } from "./apiError";
import { apiFetch } from "./apiFetch";

export async function fetchWithTimeout(
  url: URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const signal = init.signal;
  const handleAbort = (): void => controller.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  if (signal?.aborted) {
    controller.abort();
  }

  signal?.addEventListener("abort", handleAbort, { once: true });

  try {
    return await apiFetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut && !signal?.aborted) {
      throw new ApiError(
        "network",
        `The server did not answer in ${timeoutMs} ms.`,
      );
    }

    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", handleAbort);
  }
}
