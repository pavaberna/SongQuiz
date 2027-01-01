import type { Request, Response } from "express";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AUTH_COOKIE_NAME } from "../src/config/authConfig";
import { requireAuth } from "../src/middleware/requireAuth";
import { createAuthSessionToken } from "../src/services/authService";
import { loadLoginPermissions } from "../src/services/loginPermissionService";

vi.mock("../src/services/loginPermissionStore", () => ({
  findLoginPermissions: async () => [],
  storeLoginPermission: async () => undefined,
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const user = {
  email: "player@example.com",
  googleSubject: "player",
  isAdmin: false,
  name: "Player",
  picture: null,
};

function visit(token: string): { newToken: string | null; status: number } {
  const result = { newToken: null as string | null, status: 0 };
  const res = {
    clearCookie: () => res,
    cookie: (_name: string, value: string) => {
      result.newToken = value;
      return res;
    },
    json: () => res,
    locals: {},
    status: (code: number) => {
      result.status = code;
      return res;
    },
  };

  requireAuth(
    {
      cookies: { [AUTH_COOKIE_NAME]: token },
      headers: {},
    } as unknown as Request,
    res as unknown as Response,
    () => {
      result.status = 200;
    },
  );

  return result;
}

beforeEach(async () => {
  await loadLoginPermissions();
  vi.useFakeTimers();
  vi.stubEnv("AUTH_SESSION_SECRET", "test-secret");
  vi.stubEnv("ALLOWED_GOOGLE_EMAILS", user.email);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("does not renew a fresh login", () => {
  expect(visit(createAuthSessionToken(user))).toEqual({
    newToken: null,
    status: 200,
  });
});

it("keeps a regular player logged in for longer than a week", () => {
  let token = createAuthSessionToken(user);

  for (let visitCount = 0; visitCount < 4; visitCount++) {
    vi.advanceTimersByTime(5 * DAY_MS);

    const result = visit(token);

    expect(result.status).toBe(200);
    expect(result.newToken).not.toBeNull();
    token = result.newToken!;
  }
});

it("asks for a new login after a week without playing", () => {
  const token = createAuthSessionToken(user);

  vi.advanceTimersByTime(7 * DAY_MS + 1000);

  expect(visit(token)).toEqual({ newToken: null, status: 401 });
});

it("does not renew the login of a removed account", () => {
  const token = createAuthSessionToken(user);

  vi.stubEnv("ALLOWED_GOOGLE_EMAILS", "other@example.com");
  vi.advanceTimersByTime(2 * DAY_MS);

  expect(visit(token)).toEqual({ newToken: null, status: 401 });
});
