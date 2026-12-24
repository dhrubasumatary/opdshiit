export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 100;

export const ROLES = ["admin", "reception", "lab", "doctor"] as const;
export type AppRole = (typeof ROLES)[number];

export const SCREEN_ACCESS = {
  frontDesk: ["reception", "admin"],
  worklist: ["lab", "doctor", "admin"],
  resultEntry: ["lab", "doctor", "admin"],
  admin: ["admin"],
} as const satisfies Record<string, readonly AppRole[]>;

/**
 * Only doctors are permitted to sign off clinical reports.
 * Admins may view all screens but must never sign off.
 */
export const SIGN_OFF_ROLES = ["doctor"] as const satisfies readonly AppRole[];

export function getHomeRouteForRole(role: AppRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "reception":
      return "/front-desk";
    case "lab":
    case "doctor":
      return "/worklist";
  }
}

export function normalizeAppUsername(raw: string): string {
  return raw.trim().toLowerCase().normalize("NFC");
}

export function validateAppUsername(raw: string): string | null {
  if (raw !== raw.trim()) {
    return "Username cannot start or end with spaces.";
  }
  const normalized = normalizeAppUsername(raw);
  if (normalized.length < 3) {
    return "Username must be at least 3 characters.";
  }
  if (normalized.length > 40) {
    return "Username must be 40 characters or fewer.";
  }
  if (!/^[a-z0-9._-]+$/.test(normalized)) {
    return "Username may only contain lowercase letters, numbers, dots, underscores, and hyphens.";
  }
  return null;
}

export function validateAppPassword(password: string): string | null {
  if (password.length === 0) {
    return "Password is required.";
  }
  if (/^\s|\s$/u.test(password)) {
    return "Password cannot start or end with spaces.";
  }
  const codePointLength = [...password].length;
  if (codePointLength < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (codePointLength > MAX_PASSWORD_LENGTH) {
    return `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  return null;
}

export function isRoleAllowed(role: AppRole, allowed: readonly AppRole[]): boolean {
  return allowed.includes(role);
}
