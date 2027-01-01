import { randomUUID } from "node:crypto";
import { mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const RENAME_ATTEMPTS = 10;
const RENAME_RETRY_DELAY_MS = 20;
const BUSY_FILE_CODES = new Set(["EACCES", "EBUSY", "EPERM"]);

async function replaceFile(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";

      if (attempt >= RENAME_ATTEMPTS || !BUSY_FILE_CODES.has(code)) {
        throw error;
      }

      await wait(RENAME_RETRY_DELAY_MS);
    }
  }
}

export async function writeFileSafely(
  filePath: string,
  content: string | Buffer,
): Promise<void> {
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;

  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    const file = await open(temporaryPath, "w");

    try {
      await file.writeFile(content);
      await file.sync();
    } finally {
      await file.close();
    }

    await replaceFile(temporaryPath, filePath);
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);
    throw error;
  }
}
