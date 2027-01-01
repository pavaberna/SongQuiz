import { createHash } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

import type { AuthUser } from "../types/auth";
import { GameReplacedError } from "../utils/appError";

type RequestContext = {
  gameVersion: number;
  userStorageKey: string;
};

const requestContext = new AsyncLocalStorage<RequestContext>();
const gameVersions = new Map<string, number>();

export function createUserStorageKey(googleSubject: string): string {
  return createHash("sha256").update(googleSubject).digest("hex");
}

function getGameVersion(userStorageKey: string): number {
  return gameVersions.get(userStorageKey) ?? 0;
}

function getContext(): RequestContext {
  const context = requestContext.getStore();

  if (!context) {
    throw new Error("Authenticated user context is missing.");
  }

  return context;
}

export function runWithAuthenticatedUser<T>(
  user: AuthUser,
  operation: () => T,
  gameVersion?: number,
): T {
  const userStorageKey = createUserStorageKey(user.googleSubject);

  return requestContext.run(
    {
      gameVersion: gameVersion ?? getGameVersion(userStorageKey),
      userStorageKey,
    },
    operation,
  );
}

export function getRequestGameVersion(): number {
  return getContext().gameVersion;
}

export function startNewGameVersion(): void {
  const context = getContext();

  context.gameVersion = getGameVersion(context.userStorageKey) + 1;
  gameVersions.set(context.userStorageKey, context.gameVersion);
}

export function assertCurrentGameVersion(): void {
  const context = getContext();

  if (context.gameVersion !== getGameVersion(context.userStorageKey)) {
    throw new GameReplacedError();
  }
}

export function hasCurrentUserContext(): boolean {
  return requestContext.getStore() !== undefined;
}

export function getCurrentUserStorageKey(): string {
  return getContext().userStorageKey;
}
