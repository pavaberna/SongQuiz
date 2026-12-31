import { readFileSync } from "node:fs";
import path from "node:path";

function readAppVersion(): string {
  try {
    return (
      readFileSync(path.join(__dirname, "..", "version.txt"), "utf-8").trim() ||
      "unknown"
    );
  } catch {
    return "dev";
  }
}

export const APP_VERSION = readAppVersion();
