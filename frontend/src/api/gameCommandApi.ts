import type { ApiErrorResponse } from "../types/api";
import type {
  GameCommand,
  GameCommandResponse,
  GameEndReason,
} from "../types/gameCommand";
import { COMMAND_TIMEOUT_MS } from "../config/waiting";
import { API_BASE_URL } from "./apiConfig";
import { apiFetch } from "./apiFetch";

let activeEndCommand: Promise<unknown> = Promise.resolve();

export async function waitForGameEnd(): Promise<void> {
  await activeEndCommand;
}

export function sendGameCommand(
  command: GameCommand,
  options: { keepalive?: boolean; reason?: GameEndReason } = {},
): Promise<GameCommandResponse> {
  const response = postGameCommand(command, options);

  if (command === "end") {
    activeEndCommand = response.catch(() => undefined);
  }

  return response;
}

async function postGameCommand(
  command: GameCommand,
  options: { keepalive?: boolean; reason?: GameEndReason },
): Promise<GameCommandResponse> {
  const url = new URL("/api/dev/game-command", API_BASE_URL);

  const response = await apiFetch(
    url,
    {
      body: JSON.stringify({ command, reason: options.reason }),
      headers: {
        "Content-Type": "application/json",
      },
      keepalive: options.keepalive,
      method: "POST",
    },
    COMMAND_TIMEOUT_MS,
  );

  if (!response.ok) {
    const errorData = (await response
      .json()
      .catch(() => null)) as ApiErrorResponse | null;

    throw new Error(
      errorData?.error ??
        `Game command failed with status ${response.status}.`,
    );
  }

  return (await response.json()) as GameCommandResponse;
}
