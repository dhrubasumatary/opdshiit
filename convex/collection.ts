import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { applyDailyCounterDelta } from "./lib/counters";
import { toIstBusinessDate } from "./lib/dates";
import { assertNonNegativePaise } from "./lib/money";
import {
  breakdownFromPayment,
  resolvePaymentLegsAndBreakdown,
} from "./lib/payments";
import {
  paymentLegValidator,
  paymentModeValidator,
  type PaymentMode,
} from "./schema";

const FRONT_DESK_ROLES = ["reception", "admin"] as const;

async function attachEffectivePaymentModes(
  ctx: QueryCtx,
  bills: Doc<"bills">[]
) {
  return await Promise.all(
    bills.map(async (bill) => {
      const dues = await ctx.db
        .query("duePayments")
        .withIndex("by_billId", (q) => q.eq("billId", bill._id))
        .take(50);

      const modeSet = new Set<PaymentMode>();
      const settledTotal = dues.reduce((s, d) => s + d.amountPaise, 0);
      const initialPaid = Math.max(0, bill.receivedPaise - settledTotal);

      if (initialPaid > 0 || dues.length === 0) {
        if (bill.paymentLegs && bill.paymentLegs.length > 0) {
          for (const leg of bill.paymentLegs) modeSet.add(leg.mode);
        } else {
          modeSet.add(bill.paymentMode);
        }
      }
      for (const d of dues) {
        if (d.paymentLegs && d.paymentLegs.length > 0) {
          for (const leg of d.paymentLegs) modeSet.add(leg.mode);
        } else {
          modeSet.add(d.paymentMode);
        }
      }

      return {
        ...bill,
        effectiveModes:
          modeSet.size > 0 ? Array.from(modeSet) : [bill.paymentMode],
      };
    })
  );
}

/**
 * O(1) IST daily collection summary read from `dailyCounters` (zero `.collect()`).
 */
export const getDailySummary = query({
  args: {
    businessDate: v.string(),
  },
  handler: async (ctx, { businessDate }) => {
    await requireRole(ctx, ["admin"]);
    const counter = await ctx.db
      .query("dailyCounters")
      .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
      .unique();

    if (counter === null) {
      return {
        businessDate,
        billCount: 0,
        cancelledCount: 0,
        grossPaise: 0,
        discountPaise: 0,
        netPaise: 0,
        collectedPaise: 0,
        oldDuesCollectedPaise: 0,
        totalCollectedPaise: 0,
        duePaise: 0,
        cancelledPaise: 0,
        byPaymentMode: {
          cash: 0,
          upi: 0,
          card: 0,
          bank: 0,
          split: 0,
        },
      };
    }

    const oldDuesCollectedPaise = counter.oldDuesCollectedPaise ?? 0;
    return {
      businessDate: counter.businessDate,
      billCount: counter.billCount,
      cancelledCount: counter.cancelledCount,
      grossPaise: counter.grossPaise,
      discountPaise: counter.discountPaise,
      netPaise: counter.netPaise,
      collectedPaise: counter.collectedPaise,
      oldDuesCollectedPaise,
      totalCollectedPaise: counter.collectedPaise + oldDuesCollectedPaise,
      duePaise: counter.duePaise,
      cancelledPaise: counter.cancelledPaise,
      byPaymentMode: counter.byPaymentMode,
    };
  },
});

/**
 * Paginated bills for an IST business date (admin-only).
 */
export const listDailyBills = query({
  args: {
    businessDate: v.string(),
    status: v.optional(
      v.union(v.literal("paid"), v.literal("partial"), v.literal("cancelled"))
    ),
    discountedOnly: v.optional(v.boolean()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (
    ctx,
    { businessDate, status, discountedOnly, paginationOpts }
  ) => {
    await requireRole(ctx, ["admin"]);

    const result = discountedOnly
      ? await ctx.db
          .query("bills")
          .withIndex("by_businessDate_hasDiscount", (q) =>
            q.eq("businessDate", businessDate).eq("hasDiscount", true)
          )
          .order("desc")
          .paginate(paginationOpts)
      : status !== undefined
        ? await ctx.db
            .query("bills")
            .withIndex("by_businessDate_status", (q) =>
              q.eq("businessDate", businessDate).eq("status", status)
            )
            .order("desc")
            .paginate(paginationOpts)
        : await ctx.db
            .query("bills")
            .withIndex("by_businessDate_createdAt", (q) =>
              q.eq("businessDate", businessDate)
            )
            .order("desc")
            .paginate(paginationOpts);

    const filteredPage =
      discountedOnly && status !== undefined
        ? result.page.filter((bill) => bill.status === status)
        : result.page;

    return {
      ...result,
      page: await attachEffectivePaymentModes(ctx, filteredPage),
    };
  },
});

/**
 * Bounded admin-only export query for an IST business date (up to 500 rows)
 * so CSV export includes the full day instead of only the loaded UI page.
 */
export const exportDailyBills = query({
  args: {
    businessDate: v.string(),
    discountedOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, { businessDate, discountedOnly }) => {
    await requireRole(ctx, ["admin"]);
    const rows = discountedOnly
      ? await ctx.db
          .query("bills")
          .withIndex("by_businessDate_hasDiscount", (q) =>
            q.eq("businessDate", businessDate).eq("hasDiscount", true)
          )
          .order("desc")
          .take(501)
      : await ctx.db
          .query("bills")
          .withIndex("by_businessDate_createdAt", (q) =>
            q.eq("businessDate", businessDate)
          )
          .order("desc")
          .take(501);

    return {
      rows: await attachEffectivePaymentModes(ctx, rows.slice(0, 500)),
      truncated: rows.length > 500,
    };
  },
});

/**
 * Paginated due settlements collected on a given IST business date (admin-only).
 */
export const listDailyDuePayments = query({
  args: {
    businessDate: v.string(),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { businessDate, paginationOpts }) => {
    await requireRole(ctx, ["admin"]);
    return await ctx.db
      .query("duePayments")
      .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
      .order("desc")
      .paginate(paginationOpts);
  },
});

/**
 * Bounded lookup of due settlements for a single bill (used when reprinting receipts
 * so mixed-mode settlements show each payment mode and amount accurately).
 */
export const listDuePaymentsByBill = query({
  args: {
    billId: v.id("bills"),
  },
  handler: async (ctx, { billId }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    return await ctx.db
      .query("duePayments")
      .withIndex("by_billId", (q) => q.eq("billId", billId))
      .order("asc")
      .take(50);
  },
});

/**
 * Paginated unpaid partial bills ordered oldest-first so reception/admin can settle balances.
 */
export const listPendingDues = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    const result = await ctx.db
      .query("bills")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "partial"))
      .order("asc")
      .paginate(paginationOpts);

    return {
      ...result,
      page: await attachEffectivePaymentModes(ctx, result.page),
    };
  },
});

/**
 * Bounded badge count for open partial bills shown on Front Desk.
 */
export const getPendingDuesCount = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    const CAP = 100;
    const rows = await ctx.db
      .query("bills")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "partial"))
      .take(CAP + 1);
    return {
      count: Math.min(rows.length, CAP),
      capped: rows.length > CAP,
    };
  },
});

/**
 * Settles all or part of an outstanding bill balance atomically.
 * Checks idempotency first, updates bill + patient dues + today's dailyCounters,
 * and logs `bill.due_collected` to `auditLogs`.
 */
export const recordDuePayment = mutation({
  args: {
    billId: v.id("bills"),
    expectedVersion: v.number(),
    amountPaise: v.number(),
    paymentMode: paymentModeValidator,
    paymentRef: v.optional(v.string()),
    paymentLegs: v.optional(v.array(paymentLegValidator)),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, FRONT_DESK_ROLES);
    const idemKey = args.idempotencyKey.trim();
    if (idemKey.length === 0) {
      throw new ConvexError("Missing idempotencyKey.");
    }

    // 1. Idempotency check BEFORE any mutations.
    const existingPayment = await ctx.db
      .query("duePayments")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idemKey))
      .unique();
    if (existingPayment !== null) {
      if (existingPayment.billId !== args.billId) {
        throw new ConvexError("IDEMPOTENCY_KEY_CONFLICT");
      }
      const billNow = await ctx.db.get("bills", existingPayment.billId);
      return {
        paymentId: existingPayment._id,
        billId: existingPayment.billId,
        remainingDuePaise: billNow?.duePaise ?? 0,
        status: billNow?.status ?? "paid",
        replayed: true,
      };
    }

    const amountPaise = assertNonNegativePaise(args.amountPaise, "amountPaise");
    if (amountPaise <= 0) {
      throw new ConvexError("Due payment amount must be greater than 0.");
    }
    const { paymentLegs, breakdown: paymentModeBreakdown } =
      resolvePaymentLegsAndBreakdown(
        args.paymentMode,
        amountPaise,
        args.paymentLegs
      );

    const bill = await ctx.db.get("bills", args.billId);
    if (bill === null) {
      throw new ConvexError("BILL_NOT_FOUND");
    }
    if (bill.version !== args.expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (bill.status === "cancelled") {
      throw new ConvexError("BILL_ALREADY_CANCELLED");
    }
    if (bill.duePaise <= 0) {
      throw new ConvexError("NO_DUE_BALANCE");
    }
    if (amountPaise > bill.duePaise) {
      throw new ConvexError("Payment amount cannot exceed remaining due balance.");
    }

    const now = Date.now();
    const businessDate = toIstBusinessDate(now);
    const nextDuePaise = bill.duePaise - amountPaise;
    const nextReceivedPaise = bill.receivedPaise + amountPaise;
    const nextStatus = nextDuePaise === 0 ? "paid" : "partial";

    const paymentId = await ctx.db.insert("duePayments", {
      billId: bill._id,
      billNo: bill.billNo,
      patientId: bill.patientId,
      businessDate,
      amountPaise,
      paymentMode: args.paymentMode,
      paymentRef: args.paymentRef?.trim() || undefined,
      paymentLegs,
      idempotencyKey: idemKey,
      collectedBy: actor._id,
      collectedByName: actor.name,
      createdAt: now,
    });

    await ctx.db.patch("bills", bill._id, {
      receivedPaise: nextReceivedPaise,
      duePaise: nextDuePaise,
      status: nextStatus,
      version: bill.version + 1,
      updatedAt: now,
    });

    const patient = await ctx.db.get("patients", bill.patientId);
    if (patient !== null) {
      await ctx.db.patch("patients", patient._id, {
        duesPaise: Math.max(0, patient.duesPaise - amountPaise),
        updatedAt: now,
      });
    }

    const isSameDay = bill.businessDate === businessDate;
    await applyDailyCounterDelta(ctx, {
      businessDate,
      billCountDelta: 0,
      cancelledCountDelta: 0,
      grossPaiseDelta: 0,
      discountPaiseDelta: 0,
      netPaiseDelta: 0,
      collectedPaiseDelta: isSameDay ? amountPaise : 0,
      oldDuesCollectedPaiseDelta: isSameDay ? 0 : amountPaise,
      duePaiseDelta: isSameDay ? -amountPaise : 0,
      cancelledPaiseDelta: 0,
      paymentMode: args.paymentMode,
      paymentModePaiseDelta: amountPaise,
      paymentModeBreakdown,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "bill.due_collected",
      targetTable: "duePayments",
      targetId: paymentId,
      summary: `Collected due for ${bill.billNo} (${bill.patientSnapshot.uhid})`,
      metadata: {
        uhid: bill.patientSnapshot.uhid,
        billNo: bill.billNo,
        amountPaise,
        via: "due_collection",
      },
    });

    return {
      paymentId,
      billId: bill._id,
      remainingDuePaise: nextDuePaise,
      status: nextStatus,
      replayed: false,
    };
  },
});

/**
 * Recomputes a single IST day's `dailyCounters` row strictly from its bills and
 * duePayments (repairs any pre-fix same-day due counter drift).
 */
export const recomputeDailyCounter = internalMutation({
  args: {
    businessDate: v.string(),
  },
  handler: async (ctx, { businessDate }) => {
    const bills = await ctx.db
      .query("bills")
      .withIndex("by_businessDate_createdAt", (q) =>
        q.eq("businessDate", businessDate)
      )
      .take(501);
    if (bills.length > 500) {
      throw new ConvexError(
        `Too many bills on ${businessDate} for single recompute (>500).`
      );
    }

    const payments = await ctx.db
      .query("duePayments")
      .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
      .take(501);
    if (payments.length > 500) {
      throw new ConvexError(
        `Too many due payments on ${businessDate} for single recompute (>500).`
      );
    }

    let billCount = 0;
    let cancelledCount = 0;
    let grossPaise = 0;
    let discountPaise = 0;
    let netPaise = 0;
    let collectedPaise = 0;
    let oldDuesCollectedPaise = 0;
    let duePaise = 0;
    let cancelledPaise = 0;
    const byPaymentMode = {
      cash: 0,
      upi: 0,
      card: 0,
      bank: 0,
      split: 0,
    };

    for (const bill of bills) {
      billCount += 1;
      if (bill.status === "cancelled") {
        cancelledCount += 1;
        cancelledPaise += bill.netPaise;
        continue;
      }
      grossPaise += bill.grossPaise;
      discountPaise += bill.discountPaise;
      netPaise += bill.netPaise;
      duePaise += bill.duePaise;

      const billDues = await ctx.db
        .query("duePayments")
        .withIndex("by_billId", (q) => q.eq("billId", bill._id))
        .take(50);
      const settledTotal = billDues.reduce((s, d) => s + d.amountPaise, 0);
      const initialPaid = Math.max(0, bill.receivedPaise - settledTotal);
      collectedPaise += initialPaid;
      const initBreakdown = breakdownFromPayment(
        bill.paymentMode,
        initialPaid,
        bill.paymentLegs
      );
      for (const [mode, val] of Object.entries(initBreakdown)) {
        if (val !== undefined) byPaymentMode[mode as PaymentMode] += val;
      }
    }

    for (const pay of payments) {
      const parentBill = await ctx.db.get("bills", pay.billId);
      if (parentBill && parentBill.businessDate === businessDate) {
        collectedPaise += pay.amountPaise;
      } else {
        oldDuesCollectedPaise += pay.amountPaise;
      }
      const payBreakdown = breakdownFromPayment(
        pay.paymentMode,
        pay.amountPaise,
        pay.paymentLegs
      );
      for (const [mode, val] of Object.entries(payBreakdown)) {
        if (val !== undefined) byPaymentMode[mode as PaymentMode] += val;
      }
    }

    const existing = await ctx.db
      .query("dailyCounters")
      .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
      .unique();

    const now = Date.now();
    const doc = {
      businessDate,
      billCount,
      cancelledCount,
      grossPaise,
      discountPaise,
      netPaise,
      collectedPaise,
      oldDuesCollectedPaise,
      duePaise,
      cancelledPaise,
      byPaymentMode,
      updatedAt: now,
    };

    if (existing === null) {
      await ctx.db.insert("dailyCounters", doc);
    } else {
      await ctx.db.patch("dailyCounters", existing._id, doc);
    }

    return doc;
  },
});
