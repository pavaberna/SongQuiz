import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, vi } from "vitest";

const temporaryDirectory = mkdtempSync(path.join(tmpdir(), "songquiz-test-"));

vi.spyOn(process, "cwd").mockReturnValue(temporaryDirectory);
vi.stubGlobal("fetch", () => {
  throw new Error("Tests must not use the network.");
});

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterAll(() => {
  rmSync(temporaryDirectory, { recursive: true, force: true });
});
