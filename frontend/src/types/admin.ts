import type { LoggedRound } from "./gameLog";

export type LoginAccount = {
  email: string;
  isAdmin: boolean;
};

export type AdminErrorEntry = {
  appVersion?: string;
  createdAt: string;
  message: string;
  path?: string;
  phase?: string;
  player: string;
  round?: LoggedRound;
  source: string;
  statusCode?: number;
  userAgent?: string;
};
