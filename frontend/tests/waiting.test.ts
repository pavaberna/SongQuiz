import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "../src/api/apiFetch";
import { watchAudioProgress } from "../src/audio/watchAudioProgress";
import { withTimeout } from "../src/utils/withTimeout";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener("abort", () =>
      reject(new DOMException("aborted", "AbortError")),
    );
  });
}

describe("apiFetch", () => {
  it("turns a request without an answer into a network error", async () => {
    vi.stubGlobal("fetch", (_url: URL, { signal }: RequestInit) =>
      rejectOnAbort(signal!),
    );

    await expect(apiFetch("http://test/", {}, 5)).rejects.toMatchObject({
      code: "network",
    });
  });

  it("does not wait forever for the rest of an answer", async () => {
    vi.stubGlobal("fetch", async (_url: URL, { signal }: RequestInit) => ({
      arrayBuffer: () => rejectOnAbort(signal!),
      headers: new Headers(),
      status: 200,
    }));

    await expect(apiFetch("http://test/", {}, 5)).rejects.toMatchObject({
      code: "network",
    });
  });

  it("keeps a cancelled request a cancellation", async () => {
    vi.stubGlobal("fetch", (_url: URL, { signal }: RequestInit) =>
      rejectOnAbort(signal!),
    );
    const controller = new AbortController();
    const request = apiFetch("http://test/", { signal: controller.signal });
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });

  it("returns the body, the status and the headers", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response("hang", {
          headers: { "Content-Type": "audio/mpeg" },
          status: 201,
        }),
    );
    const response = await apiFetch("http://test/");

    expect(response.status).toBe(201);
    expect((await response.clone().blob()).type).toBe("audio/mpeg");
    expect(await response.text()).toBe("hang");

    vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
    expect((await apiFetch("http://test/")).status).toBe(204);
  });
});

describe("withTimeout", () => {
  it("rejects when the operation hangs and passes on a finished one", async () => {
    const hanging = new Promise<string>(() => undefined);

    await expect(
      withTimeout(hanging, 5, () => new Error("late")),
    ).rejects.toThrow("late");
    expect(
      await withTimeout(Promise.resolve("ok"), 5, () => new Error("late")),
    ).toBe("ok");
  });
});

describe("watchAudioProgress", () => {
  const audio = { currentTime: 0, play: vi.fn(async () => undefined) };
  const page = { visibilityState: "visible" };
  let isPaused = false;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", page);
    audio.currentTime = 0;
    audio.play.mockClear();
    page.visibilityState = "visible";
    isPaused = false;
  });

  function watch() {
    const onStalled = vi.fn();
    const stop = watchAudioProgress(audio as unknown as HTMLAudioElement, {
      isPaused: () => isPaused,
      onStalled,
      stallMs: 4000,
    });

    return { onStalled, stop };
  }

  it("retries once, then reports a sound that does not move", () => {
    const { onStalled } = watch();

    vi.advanceTimersByTime(3500);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(onStalled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10000);
    expect(onStalled).toHaveBeenCalledTimes(1);
  });

  it("leaves a playing, paused or hidden sound alone", () => {
    const { onStalled, stop } = watch();

    for (let second = 0; second < 20; second++) {
      audio.currentTime++;
      vi.advanceTimersByTime(1000);
    }

    isPaused = true;
    vi.advanceTimersByTime(20000);
    isPaused = false;
    page.visibilityState = "hidden";
    vi.advanceTimersByTime(20000);
    page.visibilityState = "visible";
    stop();
    vi.advanceTimersByTime(20000);

    expect(onStalled).not.toHaveBeenCalled();
    expect(audio.play).not.toHaveBeenCalled();
  });
});
