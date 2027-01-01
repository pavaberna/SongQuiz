import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/apiError";
import { apiFetch } from "../src/api/apiFetch";
import { setCurrentGameId } from "../src/api/gameIdentity";
import { submitAudioAnswer } from "../src/api/answerApi";
import { submitPendingAnswer } from "../src/features/gameplay/submitPendingAnswer";
import type { PendingAnswer } from "../src/types/answer";

vi.mock("../src/api/answerApi");

afterEach(() => {
  setCurrentGameId(null);
  vi.unstubAllGlobals();
});

it("tells the server which page and which game is asking", async () => {
  const requests: Record<string, string>[] = [];

  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    requests.push(init.headers as Record<string, string>);
    return new Response(null, { status: 204 });
  });

  await apiFetch("http://localhost", {
    headers: { "Content-Type": "application/json" },
  });
  setCurrentGameId("game");
  await apiFetch("http://localhost");

  expect(requests[0]["Content-Type"]).toBe("application/json");
  expect(requests[0]["X-Game-Client"]).not.toBe("");
  expect(requests[0]["X-Game-Id"]).toBeUndefined();
  expect(requests[1]["X-Game-Client"]).toBe(requests[0]["X-Game-Client"]);
  expect(requests[1]["X-Game-Id"]).toBe("game");
});

it("does not send an answer again when the game moved to another device", async () => {
  const replaced = new ApiError("game_replaced", "replaced");

  vi.mocked(submitAudioAnswer).mockRejectedValue(replaced);

  await expect(
    submitPendingAnswer(
      { audio: new Blob(["answer"]), recording: {} } as PendingAnswer,
      () => undefined,
      new AbortController().signal,
    ),
  ).rejects.toBe(replaced);
  expect(submitAudioAnswer).toHaveBeenCalledTimes(1);
});
