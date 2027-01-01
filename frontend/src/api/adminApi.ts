import type { AdminErrorEntry, LoginAccount } from "../types/admin";
import { API_BASE_URL } from "./apiConfig";
import { readApiError } from "./apiError";
import { apiFetch } from "./apiFetch";

async function requestAdminData<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await apiFetch(
    new URL(`/api/dev/admin/${path}`, API_BASE_URL),
    init,
  );

  if (!response.ok) {
    throw await readApiError(response, "The admin request failed.");
  }

  return (await response.json()) as T;
}

export async function fetchLoginAccounts(): Promise<LoginAccount[]> {
  return (
    await requestAdminData<{ accounts: LoginAccount[] }>("login-accounts")
  ).accounts;
}

export async function setLoginAllowed(
  email: string,
  isAllowed: boolean,
): Promise<LoginAccount[]> {
  return (
    await requestAdminData<{ accounts: LoginAccount[] }>("login-accounts", {
      body: JSON.stringify({ email, isAllowed }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    })
  ).accounts;
}

export async function fetchRecentErrors(): Promise<AdminErrorEntry[]> {
  return (await requestAdminData<{ errors: AdminErrorEntry[] }>("errors"))
    .errors;
}
