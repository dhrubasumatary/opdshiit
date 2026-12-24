/**
 * Generates a client-side UUIDv4 idempotency key for retry-safe mutations
 * (patient registration, billing, sample collection).
 */
export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}
