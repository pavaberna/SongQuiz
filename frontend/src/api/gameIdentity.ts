import { createRequestId } from "../utils/createRequestId";

const clientId = createRequestId();
let currentGameId: string | null = null;

export function setCurrentGameId(gameId: string | null): void {
  currentGameId = gameId;
}

export function getGameIdentityHeaders(): Record<string, string> {
  return {
    "X-Game-Client": clientId,
    ...(currentGameId === null ? {} : { "X-Game-Id": currentGameId }),
  };
}
