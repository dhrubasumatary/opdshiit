/**
 * Deterministic IST (Asia/Kolkata, UTC+05:30, no DST) business date helpers.
 * Safe across Convex cloud, local dev, and Vitest edge runtime.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstBusinessDate(timestampMs: number = Date.now()): string {
  const ist = new Date(timestampMs + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function compactDateKey(businessDate: string): string {
  return businessDate.replace(/-/g, "");
}

export function getIstYear(timestampMs: number = Date.now()): number {
  return new Date(timestampMs + IST_OFFSET_MS).getUTCFullYear();
}
