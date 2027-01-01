import { expect, it, vi } from "vitest";
import { apiFetch } from "../src/api/apiFetch";
import { sendGameCommand, waitForGameEnd } from "../src/api/gameCommandApi";

vi.mock("../src/api/apiFetch");
vi.mock("../src/api/apiConfig", () => ({ API_BASE_URL: "http://localhost" }));

it("waits for a running end command, even when it fails", async () => {
  let fail: (error: Error) => void = () => undefined;

  vi.mocked(apiFetch).mockReturnValue(
    new Promise((_, reject) => {
      fail = reject;
    }),
  );

  const command = sendGameCommand("end").catch(() => "failed");
  let hasWaited = false;
  const waiting = waitForGameEnd().then(() => {
    hasWaited = true;
  });

  await Promise.resolve();
  expect(hasWaited).toBe(false);

  fail(new Error("offline"));
  await waiting;
  expect(await command).toBe("failed");
});
