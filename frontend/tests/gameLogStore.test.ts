import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/apiError";
import { appendGameLogEntry } from "../src/api/gameLogApi";
import {
  saveGameLogEntry,
  sendUnsentGameLogEntries,
} from "../src/services/gameLogStore";
import type { GameLogEntry } from "../src/types/gameLog";

vi.mock("../src/api/gameLogApi");

const append = vi.mocked(appendGameLogEntry);

function createEntry(transcript: string): GameLogEntry {
  return {
    accepted: false,
    createdAt: "2026-12-31T12:00:00.000Z",
    decision: null,
    kind: "replay_decision",
    transcript,
  };
}

function getSent(): string[] {
  return append.mock.calls.map(([entry]) =>
    "transcript" in entry ? entry.transcript : "",
  );
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  append.mockResolvedValue(undefined);
  await sendUnsentGameLogEntries();
  append.mockClear();
});

describe("saveGameLogEntry", () => {
  it("keeps entries while there is no connection and sends them in order", async () => {
    append.mockRejectedValue(new TypeError("Load failed"));
    saveGameLogEntry(createEntry("first"));
    await vi.waitFor(() => expect(append).toHaveBeenCalledTimes(1));
    saveGameLogEntry(createEntry("second"));
    await vi.waitFor(() => expect(append).toHaveBeenCalledTimes(2));

    append.mockClear();
    append.mockResolvedValue(undefined);
    await sendUnsentGameLogEntries();

    expect(getSent()).toEqual(["first", "second"]);
  });

  it("does not get stuck on an entry that the server refuses", async () => {
    append.mockRejectedValueOnce(new ApiError("server_error", "invalid"));
    saveGameLogEntry(createEntry("bad"));
    saveGameLogEntry(createEntry("good"));

    await vi.waitFor(() => expect(getSent()).toEqual(["bad", "good"]));
    await sendUnsentGameLogEntries();
    expect(append).toHaveBeenCalledTimes(2);
  });
});
