import { expect, it } from "vitest";
import { ApiError, readApiError } from "../src/api/apiError";
import { getErrorMessage } from "../src/utils/errorMessages";

it("never shows the raw text of a server error", async () => {
  const error = await readApiError(
    new Response(JSON.stringify({ error: "ENOENT: no such file" }), {
      status: 500,
    }),
    "failed",
  );

  expect(getErrorMessage(error, "hu")).toBe(
    "Váratlan hiba történt a szerveren.",
  );
});

it("explains connection and login problems", () => {
  expect(getErrorMessage(new TypeError("Failed to fetch"), "hu")).toContain(
    "Nincs kapcsolat",
  );
  expect(
    getErrorMessage(new ApiError("account_not_allowed", "not allowed"), "hu"),
  ).toContain("nem lehet belépni");
});

it("leaves unknown errors to the caller", () => {
  expect(getErrorMessage(new Error("internal detail"), "hu")).toBeNull();
});
