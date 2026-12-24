export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 100;

export const ROLES = ["admin", "reception", "lab", "doctor"] as const;
export type AppRole = (typeof ROLES)[number];

export const PATIENT_GENDERS = ["male", "female", "other"] as const;
export type PatientGenderValue = (typeof PATIENT_GENDERS)[number];

export const SERVICE_DEPARTMENTS = [
  "opd",
  "hematology",
  "biochemistry",
  "microbiology",
  "histopathology",
  "radiology",
  "procedure",
] as const;
export type ServiceDepartmentValue = (typeof SERVICE_DEPARTMENTS)[number];

export const DEPARTMENT_LABELS: Record<ServiceDepartmentValue, string> = {
  opd: "OPD",
  hematology: "Hematology",
  biochemistry: "Biochemistry",
  microbiology: "Microbiology",
  histopathology: "Histopathology",
  radiology: "Radiology",
  procedure: "Procedure",
};

export const PAYMENT_MODES = ["cash", "upi", "card", "bank", "split"] as const;
export type PaymentModeValue = (typeof PAYMENT_MODES)[number];

export const PAYMENT_MODE_LABELS: Record<PaymentModeValue, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  bank: "Bank",
  split: "Split",
};

export const ORDER_STATUSES = [
  "pending_sample",
  "sample_collected",
  "draft_entered",
  "signed_off",
  "cancelled",
] as const;
export type OrderStatusValue = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatusValue, string> = {
  pending_sample: "Pending sample",
  sample_collected: "Collected",
  draft_entered: "Draft",
  signed_off: "Signed",
  cancelled: "Cancelled",
};

export const WORKLIST_DEPARTMENTS = [
  "hematology",
  "biochemistry",
  "microbiology",
  "histopathology",
  "radiology",
  "procedure",
] as const satisfies readonly ServiceDepartmentValue[];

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

export function formatPatientAgeLabel(patient: {
  ageYears: number;
  ageMonths?: number;
  ageDays?: number;
}): string {
  if (patient.ageYears > 0) {
    return `${patient.ageYears}Y`;
  }
  if (patient.ageMonths && patient.ageMonths > 0) {
    return `${patient.ageMonths}M`;
  }
  return `${patient.ageDays ?? 0}D`;
}

export function formatGenderShort(gender: PatientGenderValue): string {
  switch (gender) {
    case "male":
      return "M";
    case "female":
      return "F";
    case "other":
      return "O";
  }
}

/**
 * Parses compact prototype age input like "34", "34Y", "6M", or "12D".
 */
export function parseCompactAge(raw: string): {
  ageYears: number;
  ageMonths?: number;
  ageDays?: number;
} | null {
  const match = /^(\d{1,3})\s*([yYmMdD])?$/.exec(raw.trim());
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  const unit = (match[2] ?? "y").toLowerCase();
  if (!Number.isInteger(value) || value <= 0) {
    return null;
  }
  if (unit === "y") {
    return value <= 130 ? { ageYears: value } : null;
  }
  if (unit === "m") {
    return value <= 11 ? { ageYears: 0, ageMonths: value } : null;
  }
  return value <= 31 ? { ageYears: 0, ageDays: value } : null;
}

export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Parses a decimal rupee string (e.g. "350", "350.5", "350.50") strictly into
 * integer paise without floating-point rounding drift. Returns null if invalid.
 */
export function rupeesInputToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return 0;
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const rupees = Number(match[1]);
  const paisePart = (match[2] ?? "").padEnd(2, "0");
  const paise = Number(paisePart);
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

export function paiseToRupeesInput(paise: number): string {
  if (paise % 100 === 0) {
    return String(paise / 100);
  }
  return (paise / 100).toFixed(2);
}
