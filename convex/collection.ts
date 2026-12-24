import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { applyDailyCounterDelta } from "./lib/counters";
import { toIstBusinessDate } from "./lib/dates";
import { assertNonNegativePaise } from "./lib/money";
import { paymentModeValidator } from "./schema";

const FRONT_DESK_ROLES = ["reception", "admin"] as const;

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

    if (discountedOnly) {
      return await ctx.db
        .query("bills")
        .withIndex("by_businessDate_hasDiscount", (q) =>
          q.eq("businessDate", businessDate).eq("hasDiscount", true)
        )
        .order("desc")
        .paginate(paginationOpts);
    }

    if (status !== undefined) {
      return await ctx.db
        .query("bills")
        .withIndex("by_businessDate_status", (q) =>
          q.eq("businessDate", businessDate).eq("status", status)
        )
        .order("desc")
        .paginate(paginationOpts);
    }

    return await ctx.db
      .query("bills")
      .withIndex("by_businessDate_createdAt", (q) =>
        q.eq("businessDate", businessDate)
      )
      .order("desc")
      .paginate(paginationOpts);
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
      rows: rows.slice(0, 500),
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
    return await ctx.db
      .query("bills")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "partial"))
      .order("asc")
      .paginate(paginationOpts);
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
      return {
        paymentId: existingPayment._id,
        billId: existingPayment.billId,
        replayed: true,
      };
    }

    const amountPaise = assertNonNegativePaise(args.amountPaise, "amountPaise");
    if (amountPaise <= 0) {
      throw new ConvexError("Due payment amount must be greater than 0.");
    }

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
