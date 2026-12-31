import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, RequestTimeoutError } from "../src/api/apiError";
import { prepareGameSession } from "../src/api/gameApi";
import { withConnectionRetry } from "../src/api/withConnectionRetry";
import { prepareGame } from "../src/features/game-setup/prepareGame";
import type { PrepareGameSessionResponse } from "../src/types/game";

vi.mock("../src/api/gameApi");
vi.mock("../src/config/connection", () => ({
  CONNECTION_RETRY_DELAYS_MS: [1, 1, 1],
  HIDDEN_PAGE_CHECK_MS: 1,
}));

const connectionLost = new TypeError("Load failed");
const page = { visibilityState: "visible" };

beforeEach(() => {
  page.visibilityState = "visible";
  vi.stubGlobal("document", page);
});

describe("withConnectionRetry", () => {
  it("tries again after a lost connection and reports it", async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(connectionLost)
      .mockRejectedValueOnce(new ApiError("server_unavailable", "restarting"))
      .mockResolvedValueOnce("ok");
    const onReconnectingChange = vi.fn();

    expect(await withConnectionRetry(operation, { onReconnectingChange })).toBe(
      "ok",
    );
    expect(onReconnectingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("does not repeat a request that the server refused", async () => {
    const operation = vi.fn(async () => {
      throw new ApiError("not_enough_songs", "no songs");
    });

    await expect(withConnectionRetry(operation)).rejects.toMatchObject({
      code: "not_enough_songs",
    });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last attempt", async () => {
    const operation = vi.fn(async () => {
      throw connectionLost;
    });

    await expect(withConnectionRetry(operation)).rejects.toBe(connectionLost);
    expect(operation).toHaveBeenCalledTimes(4);
  });

  it("does not wait for a silent server more than twice", async () => {
    const operation = vi.fn(async () => {
      throw new RequestTimeoutError(5);
    });

    await expect(withConnectionRetry(operation)).rejects.toMatchObject({
      code: "network",
    });
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it("waits until the page is visible again", async () => {
    page.visibilityState = "hidden";
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(connectionLost)
      .mockResolvedValueOnce("ok");
    const result = withConnectionRetry(operation);

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(operation).toHaveBeenCalledTimes(1);

    page.visibilityState = "visible";
    expect(await result).toBe("ok");
  });

  it("stops when the player stops the game", async () => {
    const controller = new AbortController();
    const operation = vi.fn(async () => {
      queueMicrotask(() => controller.abort());
      throw connectionLost;
    });

    await expect(
      withConnectionRetry(operation, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(operation).toHaveBeenCalledTimes(1);
  });
});

describe("prepareGame", () => {
  it("repeats a lost step with the same id and starts the next one with a new id", async () => {
    const prepare = vi.mocked(prepareGameSession);
    prepare
      .mockRejectedValueOnce(connectionLost)
      .mockResolvedValueOnce({
        ready: false,
        canContinue: true,
      } as PrepareGameSessionResponse)
      .mockResolvedValueOnce({
        ready: true,
        session: { id: "game" },
      } as PrepareGameSessionResponse);

    expect(await prepareGame()).toEqual({ id: "game" });

    const ids = prepare.mock.calls.map((call) => call[1]);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[1]);
  });
});
