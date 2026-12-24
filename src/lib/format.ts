const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const IST_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Returns the business date in IST (`Asia/Kolkata`) formatted as `YYYY-MM-DD`.
 */
export function getIstBusinessDate(date: Date | number = Date.now()): string {
  return IST_DATE_FORMATTER.format(typeof date === "number" ? new Date(date) : date);
}

/**
 * Formats a UTC millisecond timestamp for display in IST.
 */
export function formatIstDateTime(timestampMs: number): string {
  return IST_DATE_TIME_FORMATTER.format(new Date(timestampMs));
}

/**
 * Formats integer paise as INR currency string (e.g. 50000 -> "₹500.00").
 */
export function formatPaise(paise: number): string {
  if (!Number.isInteger(paise)) {
    throw new Error("Money must be stored and formatted as integer paise.");
  }
  return INR_FORMATTER.format(paise / 100);
}

/**
 * Extracts 1-2 uppercase initials for a person's display name (stripping titles and role suffixes).
 */
export function getInitials(name: string, fallback = "PT"): string {
  const cleaned = name
    .replace(/\s*\([^)]+\)\s*$/, "")
    .replace(/^(Dr|Mr|Mrs|Ms|Miss|Master|Baby)\.?\s+/i, "")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
