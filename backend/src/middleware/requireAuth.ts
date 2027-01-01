import type { NextFunction, Request, Response } from "express";

import { AUTH_COOKIE_NAME, getAuthCookieOptions } from "../config/authConfig";
import {
  getRequestGameDetails,
  runWithAuthenticatedUser,
} from "../lib/requestContext";
import {
  createAuthSessionToken,
  shouldRenewAuthSession,
  verifyAuthSessionToken,
} from "../services/authService";
import { LoginPermissionsNotLoadedError } from "../services/loginPermissionService";
import type { AuthUser } from "../types/auth";

const MAX_ID_LENGTH = 100;

function readId(req: Request, headerName: string): string | null {
  const value = req.headers[headerName];

  return typeof value === "string" &&
    value !== "" &&
    value.length <= MAX_ID_LENGTH
    ? value
    : null;
}

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const sessionToken = req.cookies?.[AUTH_COOKIE_NAME];

  if (typeof sessionToken !== "string") {
    res.status(401).json({ error: "Authentication is required." });
    return;
  }

  let user: AuthUser;

  try {
    user = verifyAuthSessionToken(sessionToken);
  } catch (error) {
    if (error instanceof LoginPermissionsNotLoadedError) {
      res.status(503).json({ error: error.message });
      return;
    }

    res.clearCookie(AUTH_COOKIE_NAME, { path: "/" });
    res.status(401).json({ error: "The authentication session is invalid." });
    return;
  }

  if (shouldRenewAuthSession(sessionToken)) {
    res.cookie(
      AUTH_COOKIE_NAME,
      createAuthSessionToken(user),
      getAuthCookieOptions(),
    );
  }

  res.locals.authUser = user;
  runWithAuthenticatedUser(
    user,
    () => {
      res.locals.gameDetails = getRequestGameDetails();
      next();
    },
    {
      clientId: readId(req, "x-game-client"),
      gameId: readId(req, "x-game-id"),
    },
  );
}

export function restoreAuthenticatedUserContext(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const user = res.locals.authUser as AuthUser | undefined;

  if (!user) {
    res.status(401).json({ error: "Authentication is required." });
    return;
  }

  runWithAuthenticatedUser(user, next, res.locals.gameDetails);
}
