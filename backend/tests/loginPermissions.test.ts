import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  isLoginAllowed,
  listLoginAccounts,
  loadLoginPermissions,
  parseLoginEmail,
  setLoginAllowed,
} from "../src/services/loginPermissionService";

const stored = vi.hoisted(() => new Map<string, boolean>());

vi.mock("../src/services/loginPermissionStore", () => ({
  findLoginPermissions: async () =>
    [...stored].map(([email, isAllowed]) => ({ email, isAllowed })),
  storeLoginPermission: async (email: string, isAllowed: boolean) => {
    if (email === "broken@example.com") {
      throw new Error("The database is not available.");
    }

    stored.set(email, isAllowed);
  },
}));

beforeEach(() => {
  vi.stubEnv("ADMIN_GOOGLE_EMAILS", "admin@example.com");
  vi.stubEnv("ALLOWED_GOOGLE_EMAILS", "admin@example.com,Env@example.com");
});

afterEach(() => vi.unstubAllEnvs());

it("lets only the admin in until the list is loaded", () => {
  expect(isLoginAllowed("admin@example.com")).toBe(true);
  expect(() => isLoginAllowed("env@example.com")).toThrow("not available yet");
});

it("adds and blocks accounts, and remembers them after a restart", async () => {
  await loadLoginPermissions();
  expect(isLoginAllowed("env@example.com")).toBe(true);
  expect(isLoginAllowed("new@example.com")).toBe(false);

  await setLoginAllowed("new@example.com", true);
  await setLoginAllowed("env@example.com", false);
  await loadLoginPermissions();

  expect(isLoginAllowed("env@example.com")).toBe(false);
  expect(listLoginAccounts()).toEqual([
    { email: "admin@example.com", isAdmin: true },
    { email: "new@example.com", isAdmin: false },
  ]);

  await setLoginAllowed("env@example.com", true);
  expect(isLoginAllowed("env@example.com")).toBe(true);
});

it("changes nothing when the database cannot save it", async () => {
  await expect(setLoginAllowed("broken@example.com", true)).rejects.toThrow();
  expect(isLoginAllowed("broken@example.com")).toBe(false);
});

it("accepts only one real email address", () => {
  expect(parseLoginEmail("  Player@Example.com ")).toBe("player@example.com");

  for (const value of ["", "player", "a@b.c,d@e.f", "a b@c.d", null, 5]) {
    expect(parseLoginEmail(value)).toBeNull();
  }
});
