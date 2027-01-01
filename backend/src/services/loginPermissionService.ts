import {
  getAdminGoogleEmails,
  getAllowedGoogleEmails,
  isAdminGoogleEmail,
} from "../config/authConfig";
import {
  findLoginPermissions,
  storeLoginPermission,
} from "./loginPermissionStore";

const LOAD_RETRY_DELAY_MS = 5000;
const MAX_EMAIL_LENGTH = 254;
let storedPermissions: Map<string, boolean> | null = null;

export type LoginAccount = {
  email: string;
  isAdmin: boolean;
};

export class LoginPermissionsNotLoadedError extends Error {
  constructor() {
    super("The list of allowed accounts is not available yet.");
    this.name = "LoginPermissionsNotLoadedError";
  }
}

export function parseLoginEmail(value: unknown): string | null {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";

  return email.length <= MAX_EMAIL_LENGTH && /^[^\s@,]+@[^\s@,]+$/.test(email)
    ? email
    : null;
}

export async function loadLoginPermissions(): Promise<void> {
  const permissions = await findLoginPermissions();

  storedPermissions = new Map(
    permissions.map(({ email, isAllowed }) => [email, isAllowed]),
  );
}

export async function loadLoginPermissionsWithRetry(): Promise<void> {
  while (storedPermissions === null) {
    try {
      await loadLoginPermissions();
    } catch (error) {
      console.error("Loading the allowed accounts failed.", error);
      await new Promise((resolve) => setTimeout(resolve, LOAD_RETRY_DELAY_MS));
    }
  }
}

function getStoredPermissions(): Map<string, boolean> {
  if (storedPermissions === null) {
    throw new LoginPermissionsNotLoadedError();
  }

  return storedPermissions;
}

export function isLoginAllowed(email: string): boolean {
  return (
    isAdminGoogleEmail(email) ||
    (getStoredPermissions().get(email) ?? getAllowedGoogleEmails().has(email))
  );
}

export function listLoginAccounts(): LoginAccount[] {
  const emails = new Set([
    ...getAdminGoogleEmails(),
    ...getAllowedGoogleEmails(),
    ...getStoredPermissions().keys(),
  ]);

  return [...emails]
    .filter(isLoginAllowed)
    .map((email) => ({ email, isAdmin: isAdminGoogleEmail(email) }))
    .sort(
      (first, second) =>
        Number(second.isAdmin) - Number(first.isAdmin) ||
        first.email.localeCompare(second.email),
    );
}

export async function setLoginAllowed(
  email: string,
  isAllowed: boolean,
): Promise<void> {
  const permissions = getStoredPermissions();

  await storeLoginPermission(email, isAllowed);
  permissions.set(email, isAllowed);
}
