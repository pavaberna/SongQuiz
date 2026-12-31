import { getCurrentUserStorageKey } from "./requestContext";

const RESULT_LIFETIME_MS = 10 * 60 * 1000;
const MAX_REQUEST_ID_LENGTH = 100;

const operations = new Map<string, Promise<unknown>>();

export function readRequestId(value: unknown): string | null {
  return typeof value === "string" &&
    value !== "" &&
    value.length <= MAX_REQUEST_ID_LENGTH
    ? value
    : null;
}

export function runOnce<T>(
  requestId: string | null,
  operation: () => Promise<T>,
): Promise<T> {
  if (requestId === null) {
    return operation();
  }

  const key = `${getCurrentUserStorageKey()}:${requestId}`;
  const existingOperation = operations.get(key);

  if (existingOperation) {
    return existingOperation as Promise<T>;
  }

  const newOperation = operation();

  operations.set(key, newOperation);
  newOperation.then(
    () => {
      setTimeout(() => operations.delete(key), RESULT_LIFETIME_MS).unref();
    },
    () => {
      operations.delete(key);
    },
  );

  return newOperation;
}
