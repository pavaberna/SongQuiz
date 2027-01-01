import { expect, it } from "vitest";
import {
  describeError,
  getDeviceName,
} from "../src/features/admin/describeError";

it.each([
  ["YouTube player error: 150.", "gameplay", "A YouTube-videót nem lehetett lejátszani"],
  ['{"error":{"code":503,"status":"UNAVAILABLE"}}', "game_setup", "A Gemini túlterhelt volt"],
  ["Not enough playable songs were found (6/10).", "game_setup", "Nem volt elég lejátszható dal"],
  ["Load failed", "gameplay", "Megszakadt a kapcsolat a szerverrel"],
  ["Audio file might be corrupted or unsupported", "backend_api", "Sérült volt a felvétel"],
  ["something else", "backend_api", "Hiba a szerveren"],
  ["something else", "gameplay", "Hiba játék közben"],
])("describes %s", (message, source, expected) => {
  expect(
    describeError({ createdAt: "", message, player: "", source }, "hu"),
  ).toBe(expected);
});

it("names the device", () => {
  expect(getDeviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_4)")).toBe(
    "iPhone",
  );
  expect(getDeviceName(undefined)).toBeNull();
});
