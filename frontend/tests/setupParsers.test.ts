import { describe, expect, it } from "vitest";
import { parseMusicPeriod } from "../src/features/game-setup/parseMusicPeriod";
import { parsePlayerCount } from "../src/features/game-setup/parsePlayerCount";
import { parseTextAnswer } from "../src/features/game-setup/parseTextAnswer";
import { parseYesNo } from "../src/features/game-setup/parseYesNo";

describe("parsePlayerCount", () => {
  it.each([
    ["Hárman vagyunk.", 3],
    ["Egyedül", 1],
    ["ketten leszünk", 2],
    ["Öten!", 5],
    ["10", 10],
    ["four players", 4],
    ["négyenn", 4],
    ["Tizenegy", null],
    ["11", null],
    ["0", null],
    ["nem tudom", null],
    ["", null],
  ])("reads %j as %s", (transcript, count) => {
    expect(parsePlayerCount(transcript)).toBe(count);
  });
});

describe("parseMusicPeriod", () => {
  it.each([
    ["Kilencvenes évek.", "1990s"],
    ["90-es évek", "1990s"],
    ["the nineties", "1990s"],
    ["1980s", "1980s"],
    ["1995", "1995"],
    ["kétezres évek", "2000s"],
    ["kétezer húsz", "2020s"],
    ["mindegy", "mixed"],
    ["Bármi!", "mixed"],
    ["banán", null],
    ["", null],
  ])("reads %j as %s", (transcript, period) => {
    expect(parseMusicPeriod(transcript)).toBe(period);
  });

  it("asks again after a spoken 2000 but accepts a typed one", () => {
    expect(parseMusicPeriod("2000")).toBeNull();
    expect(parseMusicPeriod("2000", { typed: true })).toBe("2000s");
  });
});

describe("parseYesNo", () => {
  it.each([
    ["Igen!", "yes"],
    ["Mehet", "yes"],
    ["Nem, másikat.", "no"],
    ["Igen, vagyis nem", "no"],
    ["talán", null],
  ])("reads %j as %s", (transcript, answer) => {
    expect(parseYesNo(transcript)).toBe(answer);
  });
});

describe("parseTextAnswer", () => {
  it("trims the text and rejects an empty one", () => {
    expect(parseTextAnswer("  rock ")).toBe("rock");
    expect(parseTextAnswer("   ")).toBeNull();
  });
});
