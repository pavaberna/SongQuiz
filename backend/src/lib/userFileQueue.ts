import { getCurrentUserStorageKey } from "./requestContext";

const lastOperations = new Map<string, Promise<unknown>>();

export function runInUserQueue<T>(operation: () => Promise<T>): Promise<T> {
  const key = getCurrentUserStorageKey();
  const previousOperation = lastOperations.get(key) ?? Promise.resolve();
  const result = previousOperation.then(operation);
  const settled = result.then(
    () => undefined,
    () => undefined,
  );

  lastOperations.set(key, settled);
  void settled.then(() => {
    if (lastOperations.get(key) === settled) {
      lastOperations.delete(key);
    }
  });

  return result;
}
