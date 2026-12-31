import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REQUEST_LIMIT_WINDOW_MS,
  requestLimits,
} from "../src/config/requestLimits";
import { limitRequests } from "../src/middleware/limitRequests";
import { readGameLog } from "../src/services/gameLogStore";
import { asPlayer } from "./helpers/game";

function send(path: string): number {
  let status = 0;
  const res = {
    json: () => res,
    setHeader: () => res,
    status: (code: number) => {
      status = code;
      return res;
    },
  };

  limitRequests(
    { method: "POST", originalUrl: path, path } as Request,
    res as unknown as Response,
    () => {
      status = 200;
    },
  );

  return status;
}

function sendMany(path: string, count: number): number[] {
  return Array.from({ length: count }, () => send(path));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("limitRequests", () => {
  it("stops one player at the limit, but nobody else", async () => {
    await asPlayer(async () => {
      const statuses = sendMany("/gemini-songs", requestLimits.song_list + 3);

      expect(statuses.filter((status) => status === 200)).toHaveLength(
        requestLimits.song_list,
      );
      expect(statuses.at(-1)).toBe(429);
      expect(send("/interpret-artist")).toBe(200);
      await vi.waitFor(async () => expect(await readGameLog()).toHaveLength(1));
    });
    await asPlayer(async () => expect(send("/gemini-songs")).toBe(200));
  });

  it("cannot be avoided by writing the address differently", () =>
    asPlayer(async () => {
      sendMany("/gemini-songs", requestLimits.song_list);
      expect(send("/Gemini-Songs/")).toBe(429);
    }));

  it("never limits the steps of the game", () =>
    asPlayer(async () => {
      expect(new Set(sendMany("/game-command", 1000))).toEqual(new Set([200]));
    }));

  it("lets the player continue after the waiting time", () =>
    asPlayer(async () => {
      vi.useFakeTimers();
      sendMany("/gemini-songs", requestLimits.song_list + 1);
      vi.advanceTimersByTime(REQUEST_LIMIT_WINDOW_MS);
      expect(send("/gemini-songs")).toBe(200);
    }));
});
