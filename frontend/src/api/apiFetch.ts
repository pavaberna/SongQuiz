import { DEFAULT_REQUEST_TIMEOUT_MS } from "../config/waiting";
import { RequestTimeoutError } from "./apiError";
import { getGameIdentityHeaders } from "./gameIdentity";

export const AUTHENTICATION_EXPIRED_EVENT = "songquiz:authentication-expired";

const STATUSES_WITHOUT_BODY = new Set([204, 205, 304]);

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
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
    const response = await fetch(input, {
      ...init,
      credentials: "include",
      headers: { ...init.headers, ...getGameIdentityHeaders() },
      signal: controller.signal,
    });

    if (response.status === 401) {
      window.dispatchEvent(new Event(AUTHENTICATION_EXPIRED_EVENT));
    }

    if (STATUSES_WITHOUT_BODY.has(response.status)) {
      return response;
    }

    return new Response(await response.arrayBuffer(), {
      headers: response.headers,
      status: response.status,
      statusText: response.statusText,
    });
  } catch (error) {
    if (timedOut && !signal?.aborted) {
      throw new RequestTimeoutError(timeoutMs);
    }

    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", handleAbort);
  }
}
