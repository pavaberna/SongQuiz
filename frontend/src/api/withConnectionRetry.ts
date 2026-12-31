import {
  CONNECTION_RETRY_DELAYS_MS,
  HIDDEN_PAGE_CHECK_MS,
} from "../config/connection";
import { wait } from "../utils/wait";
import { ApiError, RequestTimeoutError } from "./apiError";

const MAX_TIMEOUTS = 2;

type ConnectionRetryOptions = {
  onReconnectingChange?: (isReconnecting: boolean) => void;
  signal?: AbortSignal;
};

export function isConnectionError(error: unknown): boolean {
  return error instanceof ApiError
    ? error.code === "network" || error.code === "server_unavailable"
    : error instanceof TypeError;
}

export async function withConnectionRetry<T>(
  operation: () => Promise<T>,
  { onReconnectingChange, signal }: ConnectionRetryOptions = {},
): Promise<T> {
  let hasFailed = false;
  let timeouts = 0;

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await operation();
      } catch (error) {
        if (signal?.aborted) {
          throw new DOMException("The request was cancelled.", "AbortError");
        }

        if (error instanceof RequestTimeoutError) {
          timeouts++;
        }

        if (
          timeouts >= MAX_TIMEOUTS ||
          !isConnectionError(error) ||
          attempt >= CONNECTION_RETRY_DELAYS_MS.length
        ) {
          throw error;
        }

        console.warn("The connection was interrupted, trying again.", error);

        if (!hasFailed) {
          hasFailed = true;
          onReconnectingChange?.(true);
        }

        await wait(CONNECTION_RETRY_DELAYS_MS[attempt], signal);

        while (document.visibilityState === "hidden") {
          await wait(HIDDEN_PAGE_CHECK_MS, signal);
        }
      }
    }
  } finally {
    if (hasFailed) {
      onReconnectingChange?.(false);
    }
  }
}
