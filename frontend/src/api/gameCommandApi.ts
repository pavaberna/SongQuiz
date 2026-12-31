import type { ApiErrorResponse } from "../types/api";
import type {
  GameCommand,
  GameCommandResponse,
  GameEndReason,
} from "../types/gameCommand";
import { COMMAND_TIMEOUT_MS } from "../config/waiting";
import { API_BASE_URL } from "./apiConfig";
import { apiFetch } from "./apiFetch";

export async function sendGameCommand(
  command: GameCommand,
  options: { keepalive?: boolean; reason?: GameEndReason } = {},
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
