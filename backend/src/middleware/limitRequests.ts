import type { NextFunction, Request, Response } from "express";

import {
  limitedPaths,
  REQUEST_LIMIT_WINDOW_MS,
  requestLimits,
} from "../config/requestLimits";
import { getCurrentUserStorageKey } from "../lib/requestContext";
import { logGameEvent } from "../services/gameLogStore";
import { APP_VERSION } from "../utils/appVersion";

type RequestWindow = { count: number; startedAt: number };

const windows = new Map<string, RequestWindow>();

function normalizePath(path: string): string {
  return path.toLowerCase().replace(/\/+$/, "");
}

export function limitRequests(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const limitName = limitedPaths[normalizePath(req.path)];

  if (limitName === undefined) {
    next();
    return;
  }

  const key = `${getCurrentUserStorageKey()}:${limitName}`;
  const now = Date.now();
  let window = windows.get(key);

  if (!window || now - window.startedAt >= REQUEST_LIMIT_WINDOW_MS) {
    window = { count: 0, startedAt: now };
    windows.set(key, window);
  }

  window.count++;

  const limit = requestLimits[limitName];

  if (window.count <= limit) {
    next();
    return;
  }

  const message = `Too many requests: ${limitName}, at most ${limit} in 10 minutes.`;

  if (window.count === limit + 1) {
    void logGameEvent({
      appVersion: APP_VERSION,
      kind: "error",
      message,
      method: req.method,
      path: req.originalUrl,
      source: "request_limit",
      statusCode: 429,
    });
  }

  res.setHeader(
    "Retry-After",
    Math.ceil((window.startedAt + REQUEST_LIMIT_WINDOW_MS - now) / 1000),
  );
  res.status(429).json({ code: "too_many_requests", error: message });
}
