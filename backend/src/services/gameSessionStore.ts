import { readFile, rm } from "fs/promises";
import path from "path";
import {
  assertCurrentGameVersion,
  getCurrentUserStorageKey,
  getRequestGameDetails,
} from "../lib/requestContext";
import { runInUserQueue } from "../lib/userFileQueue";
import { writeFileSafely } from "../lib/writeFileSafely";
import type { GameSession } from "../types/game";
import { GameReplacedError } from "../utils/appError";

function getCurrentGameSessionPath(): string {
  return path.join(
    process.cwd(),
    "runtime",
    "users",
    getCurrentUserStorageKey(),
    "current-game-session.json",
  );
}

export async function saveCurrentGameSession(
  session: GameSession,
): Promise<GameSession> {
  const currentGameSessionPath = getCurrentGameSessionPath();
  const fileContent = JSON.stringify(session, null, 2);

  await runInUserQueue(async () => {
    assertCurrentGameVersion();
    await writeFileSafely(currentGameSessionPath, fileContent);
  });

  return session;
}

export async function readCurrentGameSession(): Promise<GameSession> {
  const currentGameSessionPath = getCurrentGameSessionPath();
  const fileContent = await readFile(currentGameSessionPath, "utf-8");

  assertCurrentGameVersion();

  const session = JSON.parse(fileContent) as GameSession;

  if (!session.language) {
    session.language = "hu";
  }

  return session;
}

export function isGameOfRequest(
  session: GameSession,
  { canTakeOver = false } = {},
): boolean {
  const { clientId, gameId } = getRequestGameDetails();

  if (gameId !== null && gameId !== session.id) {
    return false;
  }

  return (
    (canTakeOver && gameId !== null) ||
    clientId === null ||
    session.clientId === undefined ||
    session.clientId === clientId
  );
}

export async function readGameOfRequest(
  options: { canTakeOver?: boolean } = {},
): Promise<GameSession> {
  const session = await readCurrentGameSession().catch((error: unknown) => {
    if (
      (error as NodeJS.ErrnoException).code === "ENOENT" &&
      getRequestGameDetails().gameId !== null
    ) {
      throw new GameReplacedError();
    }

    throw error;
  });

  if (!isGameOfRequest(session, options)) {
    throw new GameReplacedError();
  }

  return session;
}

export async function deleteCurrentGameSession(): Promise<void> {
  const currentGameSessionPath = getCurrentGameSessionPath();

  await runInUserQueue(() => rm(currentGameSessionPath, { force: true }));
}
