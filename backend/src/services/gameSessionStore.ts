import { mkdir, readFile, rm, writeFile } from "fs/promises";
import path from "path";
import {
  assertCurrentGameVersion,
  getCurrentUserStorageKey,
} from "../lib/requestContext";
import { runInUserQueue } from "../lib/userFileQueue";
import type { GameSession } from "../types/game";

function getGameSessionPaths(): {
  currentGameSessionPath: string;
  userRuntimeDir: string;
} {
  const userRuntimeDir = path.join(
    process.cwd(),
    "runtime",
    "users",
    getCurrentUserStorageKey(),
  );

  return {
    currentGameSessionPath: path.join(
      userRuntimeDir,
      "current-game-session.json",
    ),
    userRuntimeDir,
  };
}

export async function saveCurrentGameSession(
  session: GameSession,
): Promise<GameSession> {
  const { currentGameSessionPath, userRuntimeDir } = getGameSessionPaths();

  const fileContent = JSON.stringify(session, null, 2);

  await runInUserQueue(async () => {
    await mkdir(userRuntimeDir, { recursive: true });
    assertCurrentGameVersion();
    await writeFile(currentGameSessionPath, fileContent, "utf-8");
  });

  return session;
}

export async function readCurrentGameSession(): Promise<GameSession> {
  const { currentGameSessionPath } = getGameSessionPaths();
  const fileContent = await readFile(currentGameSessionPath, "utf-8");

  assertCurrentGameVersion();

  const session = JSON.parse(fileContent) as GameSession;

  if (!session.language) {
    session.language = "hu";
  }

  return session;
}

export async function deleteCurrentGameSession(): Promise<void> {
  const { currentGameSessionPath } = getGameSessionPaths();

  await runInUserQueue(() => rm(currentGameSessionPath, { force: true }));
}
