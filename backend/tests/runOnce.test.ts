import { describe, expect, it, vi } from "vitest";
import { readRequestId, runOnce } from "../src/lib/runOnce";
import { asPlayer } from "./helpers/game";

describe("runOnce", () => {
  it("runs a repeated request once, even while the first one is running", () =>
    asPlayer(async () => {
      let finish: (value: string) => void = () => undefined;
      const operation = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            finish = resolve;
          }),
      );
      const first = runOnce("id", operation);
      const repeated = runOnce("id", operation);
      finish("list");

      expect(await Promise.all([first, repeated])).toEqual(["list", "list"]);
      expect(await runOnce("id", operation)).toBe("list");
      expect(operation).toHaveBeenCalledTimes(1);
    }));

  it("runs a failed request again", () =>
    asPlayer(async () => {
      const operation = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error("down"))
        .mockResolvedValueOnce("list");

      await expect(runOnce("id", operation)).rejects.toThrow("down");
      expect(await runOnce("id", operation)).toBe("list");
    }));

  it("never shares a result between players or different requests", async () => {
    const operation = vi.fn(async () => "list");

    await asPlayer(() => runOnce("id", operation));
    await asPlayer(async () => {
      await runOnce("id", operation);
      await runOnce("other", operation);
      await runOnce(null, operation);
      await runOnce(null, operation);
    });

    expect(operation).toHaveBeenCalledTimes(5);
  });

  it("accepts only a reasonable request id", () => {
    expect(readRequestId("abc")).toBe("abc");
    expect(readRequestId("")).toBeNull();
    expect(readRequestId("x".repeat(101))).toBeNull();
    expect(readRequestId({})).toBeNull();
  });
});
