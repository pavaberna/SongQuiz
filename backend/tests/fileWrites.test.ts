import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { expect, it } from "vitest";
import { writeFileSafely } from "../src/lib/writeFileSafely";
import {
  addPlayedArtistSong,
  readPlayedArtistTitles,
} from "../src/services/artistHistoryStore";
import {
  addSongToHistory,
  readSongHistory,
} from "../src/services/songHistoryStore";
import { asPlayer, createSong } from "./helpers/game";

it("never shows a half-written file to a reader", async () => {
  const directory = path.join(process.cwd(), "safe-writes");
  const filePath = path.join(directory, "data.json");
  const contents = Array.from({ length: 40 }, (_, index) =>
    JSON.stringify({ index, text: "x".repeat(200_000) }),
  );
  let isWriting = true;

  await writeFileSafely(filePath, contents[0]);

  const reading = (async () => {
    while (isWriting) {
      expect(contents).toContain(await readFile(filePath, "utf-8"));
      await wait(30 + Math.random() * 30);
    }
  })();

  for (const content of contents) {
    await writeFileSafely(filePath, content);
  }

  isWriting = false;
  await reading;
  expect(await readdir(directory)).toEqual(["data.json"]);
});

it("keeps the old file and cleans up when the write fails", async () => {
  const directory = path.join(process.cwd(), "failed-write");

  await mkdir(path.join(directory, "data.json"), { recursive: true });
  await expect(
    writeFileSafely(path.join(directory, "data.json"), "new"),
  ).rejects.toThrow();
  expect(await readdir(directory)).toEqual(["data.json"]);
});

it("loses no song when several are saved at the same time", () =>
  asPlayer(async () => {
    const songs = Array.from({ length: 10 }, (_, index) =>
      createSong(`Artist ${index}`, `Title ${index}`),
    );

    await Promise.all(
      songs.flatMap((song) => [
        addSongToHistory(song),
        addPlayedArtistSong("artist", song),
      ]),
    );

    expect(await readSongHistory()).toHaveLength(10);
    expect((await readPlayedArtistTitles("artist")).size).toBe(10);
  }));
