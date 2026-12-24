import type { MutationCtx } from "../_generated/server";

/**
 * Atomically increments and returns the next sequence number for a given scope.
 * Runs inside Convex's serializable OCC mutation transaction (Rule 5).
 *
 * Always check idempotency keys BEFORE calling `nextSequence` so retried
 * mutations do not burn sequence numbers.
 */
export async function nextSequence(
  ctx: MutationCtx,
  scopeKey: string
): Promise<number> {
  const existing = await ctx.db
    .query("sequences")
    .withIndex("by_scopeKey", (q) => q.eq("scopeKey", scopeKey))
    .unique();

  const now = Date.now();
  if (existing === null) {
    await ctx.db.insert("sequences", {
      scopeKey,
      value: 1,
      updatedAt: now,
    });
    return 1;
  }

  const nextValue = existing.value + 1;
  await ctx.db.patch("sequences", existing._id, {
    value: nextValue,
    updatedAt: now,
  });
  return nextValue;
}

export function formatUhid(year: number, seq: number): string {
  return `OPD-${year}-${String(seq).padStart(5, "0")}`;
}

export function formatBillNo(yyyymmdd: string, seq: number): string {
  return `BILL-${yyyymmdd}-${String(seq).padStart(4, "0")}`;
}

export function formatLabNo(yyyymmdd: string, seq: number): string {
  return `LAB-${yyyymmdd}-${String(seq).padStart(3, "0")}`;
}
