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

/**
 * Removes legacy trailing role suffixes such as " (Doctor)" or " (Reception)" from display names.
 */
export function stripRoleSuffix(name: string): string {
  return name.replace(/\s*\((?:Admin|Reception|Lab|Doctor)\)\s*$/i, "").trim();
}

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
    return patient.ageMonths && patient.ageMonths > 0
      ? `${patient.ageYears}Y ${patient.ageMonths}M`
      : `${patient.ageYears}Y`;
  }
  if (patient.ageMonths && patient.ageMonths > 0) {
    return patient.ageDays && patient.ageDays > 0
      ? `${patient.ageMonths}M ${patient.ageDays}D`
      : `${patient.ageMonths}M`;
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
 * Parses compact age input: "34", "34Y", "6M", "18M", "0D", "45D", or compound "1Y 6M" / "1y 6m 10d".
 */
export function parseCompactAge(raw: string): {
  ageYears: number;
  ageMonths?: number;
  ageDays?: number;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const compound = /^(?:(\d{1,3})\s*[yY])?(?:\s*(\d{1,2})\s*[mM])?(?:\s*(\d{1,2})\s*[dD])?$/.exec(
    trimmed
  );
  if (compound && (compound[1] !== undefined || compound[2] !== undefined || compound[3] !== undefined)) {
    const rawYears = compound[1] ? Number(compound[1]) : 0;
    const rawMonths = compound[2] ? Number(compound[2]) : 0;
    const rawDays = compound[3] ? Number(compound[3]) : 0;
    if (rawYears > 130 || rawMonths > 23 || rawDays > 90) return null;
    // Only newborn `0D` is valid with all zeros.
    if (rawYears === 0 && rawMonths === 0 && rawDays === 0 && !compound[3]) {
      return null;
    }
    const extraYears = Math.floor(rawMonths / 12);
    const ageYears = rawYears + extraYears;
    const ageMonths = rawMonths % 12;
    if (ageYears > 130) return null;
    return {
      ageYears,
      ...(ageMonths > 0 ? { ageMonths } : {}),
      ...(rawDays > 0 || (ageYears === 0 && ageMonths === 0)
        ? { ageDays: rawDays }
        : {}),
    };
  }

  const plainYears = /^(\d{1,3})$/.exec(trimmed);
  if (plainYears) {
    const y = Number(plainYears[1]);
    return Number.isInteger(y) && y > 0 && y <= 130 ? { ageYears: y } : null;
  }
  return null;
}

export function normalizeIndianMobile(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 14 && digits.startsWith("0091")) {
    digits = digits.slice(4);
  } else if (digits.length === 13 && digits.startsWith("910")) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits;
}

/**
 * Parses a decimal rupee string (e.g. "350", "1,000.50", "₹500") strictly into
 * integer paise without floating-point rounding drift. Returns null if invalid.
 */
export function rupeesInputToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "");
  if (cleaned === "") {
    return 0;
  }
  const normalized = cleaned.endsWith(".") ? cleaned.slice(0, -1) : cleaned;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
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
