import type { MutationCtx } from "../_generated/server";
import type { PaymentMode } from "../schema";

export type DailyCounterDelta = {
  businessDate: string;
  billCountDelta: number;
  cancelledCountDelta: number;
  grossPaiseDelta: number;
  discountPaiseDelta: number;
  netPaiseDelta: number;
  collectedPaiseDelta: number;
  oldDuesCollectedPaiseDelta?: number;
  duePaiseDelta: number;
  cancelledPaiseDelta: number;
  paymentMode: PaymentMode;
  paymentModePaiseDelta: number;
};

/**
 * Maintains O(1) daily collection rollups per IST business date.
 * Updates run inside the same mutation transaction as bill/due writes.
 */
export async function applyDailyCounterDelta(
  ctx: MutationCtx,
  delta: DailyCounterDelta
): Promise<void> {
  const existing = await ctx.db
    .query("dailyCounters")
    .withIndex("by_businessDate", (q) => q.eq("businessDate", delta.businessDate))
    .unique();

  const oldDuesDelta = delta.oldDuesCollectedPaiseDelta ?? 0;
  const now = Date.now();
  if (existing === null) {
    const byPaymentMode = {
      cash: 0,
      upi: 0,
      card: 0,
      bank: 0,
      split: 0,
    };
    byPaymentMode[delta.paymentMode] = delta.paymentModePaiseDelta;

    await ctx.db.insert("dailyCounters", {
      businessDate: delta.businessDate,
      billCount: delta.billCountDelta,
      cancelledCount: delta.cancelledCountDelta,
      grossPaise: delta.grossPaiseDelta,
      discountPaise: delta.discountPaiseDelta,
      netPaise: delta.netPaiseDelta,
      collectedPaise: delta.collectedPaiseDelta,
      oldDuesCollectedPaise: oldDuesDelta,
      duePaise: delta.duePaiseDelta,
      cancelledPaise: delta.cancelledPaiseDelta,
      byPaymentMode,
      updatedAt: now,
    });
    return;
  }

  const nextByMode = { ...existing.byPaymentMode };
  nextByMode[delta.paymentMode] =
    nextByMode[delta.paymentMode] + delta.paymentModePaiseDelta;

  await ctx.db.patch("dailyCounters", existing._id, {
    billCount: existing.billCount + delta.billCountDelta,
    cancelledCount: existing.cancelledCount + delta.cancelledCountDelta,
    grossPaise: existing.grossPaise + delta.grossPaiseDelta,
    discountPaise: existing.discountPaise + delta.discountPaiseDelta,
    netPaise: existing.netPaise + delta.netPaiseDelta,
    collectedPaise: existing.collectedPaise + delta.collectedPaiseDelta,
    oldDuesCollectedPaise:
      (existing.oldDuesCollectedPaise ?? 0) + oldDuesDelta,
    duePaise: existing.duePaise + delta.duePaiseDelta,
    cancelledPaise: existing.cancelledPaise + delta.cancelledPaiseDelta,
    byPaymentMode: nextByMode,
    updatedAt: now,
  });
}
