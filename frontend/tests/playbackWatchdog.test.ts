import { describe, expect, it } from "vitest";
import {
  createPlaybackWatchdog,
  type PlaybackAction,
} from "../src/features/gameplay/playbackWatchdog";

const STEP_MS = 250;
const START = 40;
const CLIP = 20;

type Player = { position: number | null; state: number | null };

function createRun() {
  const watchdog = createPlaybackWatchdog(START, CLIP);

  function run(
    seconds: number,
    getPlayer: (second: number) => Player,
  ): { action: PlaybackAction; second: number }[] {
    const actions: { action: PlaybackAction; second: number }[] = [];

    for (let ms = STEP_MS; ms <= seconds * 1000; ms += STEP_MS) {
      const action = watchdog.check({
        elapsedMs: STEP_MS,
        ...getPlayer(ms / 1000),
      });

      if (action !== "none") {
        actions.push({ action, second: ms / 1000 });
      }

      if (action === "complete" || action === "fail") {
        break;
      }
    }

    return actions;
  }

  return { run, watchdog };
}

const playing = (second: number) => ({ position: START + second, state: 1 });

describe("createPlaybackWatchdog", () => {
  it("ends the clip when YouTube never says that it is over", () => {
    const [last] = createRun().run(60, playing);

    expect(last.action).toBe("complete");
    expect(last.second).toBeCloseTo(CLIP, 0);
  });

  it("does not end the clip on a position left over from the last song", () => {
    const { run } = createRun();

    expect(run(1, () => ({ position: 300, state: 1 }))).toEqual([]);
    const [last] = run(60, playing);
    expect(last.second).toBeGreaterThan(CLIP - 2);
  });

  it("ends the clip when the video is shorter than expected", () => {
    const { run } = createRun();

    run(6, playing);
    expect(run(10, () => ({ position: START + 6, state: 0 }))).toEqual([
      { action: "complete", second: 1.5 },
    ]);
  });

  it("asks for a tap when the song does not start and gives up after a minute", () => {
    expect(createRun().run(120, () => ({ position: 0, state: -1 }))).toEqual([
      { action: "ask_for_tap", second: 2 },
      { action: "fail", second: 60 },
    ]);
  });

  it("gives up when the player never loads", () => {
    expect(
      createRun().run(120, () => ({ position: null, state: null })),
    ).toEqual([{ action: "fail", second: 20 }]);
  });

  it("tries to restart a frozen song, then gives up", () => {
    const { run } = createRun();

    run(6, playing);
    expect(run(60, () => ({ position: START + 6, state: 3 }))).toEqual([
      { action: "nudge", second: 5 },
      { action: "fail", second: 20 },
    ]);
  });

  it("does not count short loading as played time", () => {
    const { run } = createRun();

    run(6, playing);
    expect(run(4, () => ({ position: START + 6, state: 3 }))).toEqual([]);
    const [last] = run(60, (second) => playing(6 + second));
    expect(last.action).toBe("complete");
    expect(last.second).toBeCloseTo(CLIP - 6, 0);
  });

  it("starts counting again after a pause", () => {
    const { run, watchdog } = createRun();
    const frozen = () => ({ position: START + 6, state: 3 });

    run(6, playing);
    run(19, frozen);
    watchdog.forgetWaiting();
    expect(run(4, frozen)).toEqual([]);
  });
});
