import { createHash } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

import type { AuthUser } from "../types/auth";
import { GameReplacedError } from "../utils/appError";

export type GameClient = {
  clientId: string | null;
  gameId: string | null;
};

type RequestContext = GameClient & {
  gameVersion: number;
  userStorageKey: string;
};

type GameVersion = {
  clientId: string | null;
  isSettingUp: boolean;
  number: number;
};

const requestContext = new AsyncLocalStorage<RequestContext>();
const gameVersions = new Map<string, GameVersion>();

export function createUserStorageKey(googleSubject: string): string {
  return createHash("sha256").update(googleSubject).digest("hex");
}

function getGameVersion(userStorageKey: string): GameVersion {
  return (
    gameVersions.get(userStorageKey) ?? {
      clientId: null,
      isSettingUp: false,
      number: 0,
    }
  );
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
  { clientId = null, gameId = null, gameVersion }: Partial<RequestContext> = {},
): T {
  const userStorageKey = createUserStorageKey(user.googleSubject);

  return requestContext.run(
    {
      clientId,
      gameId,
      gameVersion: gameVersion ?? getGameVersion(userStorageKey).number,
      userStorageKey,
    },
    operation,
  );
}

export function getRequestGameDetails(): GameClient & { gameVersion: number } {
  const { clientId, gameId, gameVersion } = getContext();

  return { clientId, gameId, gameVersion };
}

function changeGameVersion(isSettingUp: boolean): void {
  const context = getContext();

  context.gameVersion = getGameVersion(context.userStorageKey).number + 1;
  gameVersions.set(context.userStorageKey, {
    clientId: context.clientId,
    isSettingUp,
    number: context.gameVersion,
  });
}

function isStartedByAnotherClient({ clientId }: GameVersion): boolean {
  const requestClientId = getContext().clientId;

  return (
    clientId !== null && requestClientId !== null && clientId !== requestClientId
  );
}

export function startGameSetup(): void {
  changeGameVersion(true);
}

export function finishGameSetup(): void {
  const { gameVersion, userStorageKey } = getContext();
  const version = getGameVersion(userStorageKey);

  if (version.number === gameVersion) {
    gameVersions.set(userStorageKey, { ...version, isSettingUp: false });
  }
}

export function cancelRunningRequests(hasOwnGame: boolean): void {
  const version = getGameVersion(getContext().userStorageKey);

  if (
    isStartedByAnotherClient(version) &&
    (version.isSettingUp || !hasOwnGame)
  ) {
    return;
  }

  changeGameVersion(false);
}

export function assertOwnGameSetup(): void {
  if (isStartedByAnotherClient(getGameVersion(getContext().userStorageKey))) {
    throw new GameReplacedError();
  }
}

export function assertCurrentGameVersion(): void {
  const context = getContext();

  if (context.gameVersion !== getGameVersion(context.userStorageKey).number) {
    throw new GameReplacedError();
  }
}

export function hasCurrentUserContext(): boolean {
  return requestContext.getStore() !== undefined;
}

export function getCurrentUserStorageKey(): string {
  return getContext().userStorageKey;
}
