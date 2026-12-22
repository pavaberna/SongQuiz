import type { ApiErrorCode, ApiErrorResponse } from "../types/api";

export class ApiError extends Error {
  code: ApiErrorCode;
  params?: Record<string, string | number>;

  constructor(
    code: ApiErrorCode,
    message: string,
    params?: Record<string, string | number>,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.params = params;
  }
}

const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

/** The error of a failed response, with the backend's code when it sent one. */
export async function readApiError(
  response: Response,
  fallbackMessage: string,
): Promise<ApiError> {
  const data = (await response
    .json()
    .catch(() => null)) as ApiErrorResponse | null;
  const code =
    data?.code ??
    (UNAVAILABLE_STATUSES.has(response.status)
      ? "server_unavailable"
      : "server_error");

  return new ApiError(code, data?.error ?? fallbackMessage, data?.params);
}
