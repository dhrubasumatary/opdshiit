import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { formatPatientAgeLabel } from "./lib/constants";
import { applyDailyCounterDelta } from "./lib/counters";
import { compactDateKey, toIstBusinessDate } from "./lib/dates";
import { assertNonNegativePaise, computeLineAmounts } from "./lib/money";
import { formatBillNo, formatLabNo, nextSequence } from "./lib/sequences";
import { paymentModeValidator } from "./schema";

const FRONT_DESK_ROLES = ["reception", "admin"] as const;
const BILL_VIEW_ROLES = ["reception", "lab", "doctor", "admin"] as const;

export const getById = query({
  args: {
    billId: v.id("bills"),
  },
  handler: async (ctx, { billId }) => {
    await requireRole(ctx, BILL_VIEW_ROLES);
    return await ctx.db.get("bills", billId);
  },
});

export const listByPatient = query({
  args: {
    patientId: v.id("patients"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { patientId, paginationOpts }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    return await ctx.db
      .query("bills")
      .withIndex("by_patient_createdAt", (q) => q.eq("patientId", patientId))
      .order("desc")
      .paginate(paginationOpts);
  },
});

export const getDailyCounter = query({
  args: {
    businessDate: v.string(),
  },
  handler: async (ctx, { businessDate }) => {
    await requireRole(ctx, ["admin"]);
    return await ctx.db
      .query("dailyCounters")
      .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
      .unique();
  },
});

/**
 * Creates an OPD bill atomically:
 * - Checks idempotency key BEFORE allocating sequence numbers
 * - Recomputes every line price strictly from server `services`/`packages` docs
 * - Generates `BILL-YYYYMMDD-NNNN` and conditional `LAB-YYYYMMDD-NNN`
 * - Updates `patients.duesPaise`, O(1) `dailyCounters`, and `auditLogs`
 */
export const create = mutation({
  args: {
    patientId: v.id("patients"),
    items: v.array(
      v.object({
        kind: v.union(v.literal("service"), v.literal("package")),
        serviceId: v.optional(v.id("services")),
        packageId: v.optional(v.id("packages")),
        quantity: v.number(),
        lineDiscountPaise: v.optional(v.number()),
      })
    ),
    billDiscountPaise: v.optional(v.number()),
    discountCategory: v.optional(v.string()),
    discountApprover: v.optional(v.string()),
    homeCollector: v.optional(v.string()),
    remarks: v.optional(v.string()),
    paymentMode: paymentModeValidator,
    paymentRef: v.optional(v.string()),
    receivedPaise: v.number(),
    hideDiscountOnPrint: v.optional(v.boolean()),
    packagePrintMode: v.optional(
      v.union(v.literal("summary"), v.literal("itemized"))
    ),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, FRONT_DESK_ROLES);
    const idemKey = args.idempotencyKey.trim();
    if (idemKey.length === 0) {
      throw new ConvexError("Missing idempotencyKey.");
    }

    const existing = await ctx.db
      .query("bills")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idemKey))
      .unique();
    if (existing !== null) {
      return {
        billId: existing._id,
        billNo: existing.billNo,
        labNo: existing.labNo,
        replayed: true,
      };
    }

    if (args.items.length === 0) {
      throw new ConvexError("Add at least one test, consult, or package.");
    }

    const patient = await ctx.db.get("patients", args.patientId);
    if (patient === null || !patient.isActive) {
      throw new ConvexError("PATIENT_NOT_FOUND");
    }

    const resolvedItems: Array<{
      kind: "service" | "package";
      refId: string;
      code: string;
      name: string;
      department: string;
      quantity: number;
      unitPricePaise: number;
      lineGrossPaise: number;
      lineDiscountPaise: number;
      lineNetPaise: number;
      requiresReport: boolean;
      includedServices?: Array<{ code: string; name: string }>;
    }> = [];

    let grossPaise = 0;
    let totalLineDiscountPaise = 0;
    let hasReportableItem = false;

    for (const item of args.items) {
      if (item.kind === "service") {
        if (!item.serviceId) {
          throw new ConvexError("Missing serviceId for service line.");
        }
        const service = await ctx.db.get("services", item.serviceId);
        if (service === null || !service.isActive) {
          throw new ConvexError("SERVICE_NOT_FOUND");
        }
        const amounts = computeLineAmounts(
          service.pricePaise,
          item.quantity,
          item.lineDiscountPaise ?? 0
        );
        grossPaise += amounts.lineGrossPaise;
        totalLineDiscountPaise += amounts.lineDiscountPaise;
        if (service.requiresReport) {
          hasReportableItem = true;
        }
        resolvedItems.push({
          kind: "service",
          refId: service._id,
          code: service.code,
          name: service.name,
          department: service.department,
          quantity: item.quantity,
          unitPricePaise: service.pricePaise,
          ...amounts,
          requiresReport: service.requiresReport,
        });
      } else {
        if (!item.packageId) {
          throw new ConvexError("Missing packageId for package line.");
        }
        const pkg = await ctx.db.get("packages", item.packageId);
        if (pkg === null || !pkg.isActive) {
          throw new ConvexError("PACKAGE_NOT_FOUND");
        }
        const includedDocs = await Promise.all(
          pkg.serviceIds.map((sid) => ctx.db.get("services", sid))
        );
        const includedServices = includedDocs
          .filter((doc): doc is NonNullable<typeof doc> => doc !== null)
          .map((doc) => ({ code: doc.code, name: doc.name }));
        const pkgRequiresReport = includedDocs.some(
          (doc) => doc !== null && doc.requiresReport
        );
        if (pkgRequiresReport) {
          hasReportableItem = true;
        }
        const amounts = computeLineAmounts(
          pkg.pricePaise,
          item.quantity,
          item.lineDiscountPaise ?? 0
        );
        grossPaise += amounts.lineGrossPaise;
        totalLineDiscountPaise += amounts.lineDiscountPaise;
        resolvedItems.push({
          kind: "package",
          refId: pkg._id,
          code: pkg.code,
          name: pkg.name,
          department: "package",
          quantity: item.quantity,
          unitPricePaise: pkg.pricePaise,
          ...amounts,
          requiresReport: pkgRequiresReport,
          includedServices,
        });
      }
    }

    const billDiscountPaise = assertNonNegativePaise(
      args.billDiscountPaise ?? 0,
      "billDiscountPaise"
    );
    const totalDiscountPaise = totalLineDiscountPaise + billDiscountPaise;
    if (totalDiscountPaise > grossPaise) {
      throw new ConvexError("Discount cannot exceed total bill amount.");
    }
    if (totalDiscountPaise > 0 && !args.discountApprover?.trim()) {
      throw new ConvexError(
        "Discount approver is required when a discount is applied."
      );
    }

    const netPaise = grossPaise - totalDiscountPaise;
    const receivedPaise = assertNonNegativePaise(
      args.receivedPaise,
      "receivedPaise"
    );
    if (receivedPaise > netPaise) {
      throw new ConvexError("Received amount cannot exceed total bill amount.");
    }
    const duePaise = netPaise - receivedPaise;
    const status = duePaise === 0 ? "paid" : "partial";

    const now = Date.now();
    const businessDate = toIstBusinessDate(now);
    const dateKey = compactDateKey(businessDate);
    const billSeq = await nextSequence(ctx, `BILL:${dateKey}`);
    const billNo = formatBillNo(dateKey, billSeq);

    let labNo: string | undefined;
    if (hasReportableItem) {
      const labSeq = await nextSequence(ctx, `LAB:${dateKey}`);
      labNo = formatLabNo(dateKey, labSeq);
    }

    const billId = await ctx.db.insert("bills", {
      billNo,
      labNo,
      patientId: patient._id,
      patientSnapshot: {
        uhid: patient.uhid,
        fullName: patient.fullName,
        mobile: patient.mobile,
        ageLabel: formatPatientAgeLabel(patient),
        gender: patient.gender,
      },
      businessDate,
      items: resolvedItems,
      grossPaise,
      discountPaise: totalDiscountPaise,
      discountCategory: args.discountCategory?.trim() || undefined,
      discountApprover: args.discountApprover?.trim() || undefined,
      homeCollector: args.homeCollector?.trim() || undefined,
      remarks: args.remarks?.trim() || undefined,
      netPaise,
      receivedPaise,
      duePaise,
      paymentMode: args.paymentMode,
      paymentRef: args.paymentRef?.trim() || undefined,
      hideDiscountOnPrint: args.hideDiscountOnPrint ?? false,
      packagePrintMode: args.packagePrintMode ?? "summary",
      status,
      version: 1,
      idempotencyKey: idemKey,
      createdBy: actor._id,
      createdAt: now,
      updatedAt: now,
    });

    if (duePaise > 0) {
      await ctx.db.patch("patients", patient._id, {
        duesPaise: patient.duesPaise + duePaise,
        updatedAt: now,
      });
    }

    await applyDailyCounterDelta(ctx, {
      businessDate,
      billCountDelta: 1,
      cancelledCountDelta: 0,
      grossPaiseDelta: grossPaise,
      discountPaiseDelta: totalDiscountPaise,
      netPaiseDelta: netPaise,
      collectedPaiseDelta: receivedPaise,
      duePaiseDelta: duePaise,
      cancelledPaiseDelta: 0,
      paymentMode: args.paymentMode,
      paymentModePaiseDelta: receivedPaise,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "bill.created",
      targetTable: "bills",
      targetId: billId,
      summary: `Created bill ${billNo} for ${patient.fullName} (${patient.uhid})`,
      metadata: {
        uhid: patient.uhid,
        billNo,
        amountPaise: netPaise,
        via: "front_desk",
      },
    });

    return { billId, billNo, labNo, replayed: false };
  },
});

/**
 * Soft-cancels a bill (Rule 7: never delete bills) and reverses patient dues + dailyCounters.
 */
export const cancel = mutation({
  args: {
    billId: v.id("bills"),
    expectedVersion: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, { billId, expectedVersion, reason }) => {
    const actor = await requireRole(ctx, FRONT_DESK_ROLES);
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      throw new ConvexError("Cancellation reason must be at least 5 characters.");
    }

    const bill = await ctx.db.get("bills", billId);
    if (bill === null) {
      throw new ConvexError("BILL_NOT_FOUND");
    }
    if (bill.version !== expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (bill.status === "cancelled") {
      throw new ConvexError("BILL_ALREADY_CANCELLED");
    }

    const now = Date.now();
    await ctx.db.patch("bills", billId, {
      status: "cancelled",
      cancelReason: trimmedReason,
      cancelledBy: actor._id,
      cancelledAt: now,
      version: bill.version + 1,
      updatedAt: now,
    });

    if (bill.duePaise > 0) {
      const patient = await ctx.db.get("patients", bill.patientId);
      if (patient !== null) {
        await ctx.db.patch("patients", patient._id, {
          duesPaise: Math.max(0, patient.duesPaise - bill.duePaise),
          updatedAt: now,
        });
      }
    }

    await applyDailyCounterDelta(ctx, {
      businessDate: bill.businessDate,
      billCountDelta: 0,
      cancelledCountDelta: 1,
      grossPaiseDelta: -bill.grossPaise,
      discountPaiseDelta: -bill.discountPaise,
      netPaiseDelta: -bill.netPaise,
      collectedPaiseDelta: -bill.receivedPaise,
      duePaiseDelta: -bill.duePaise,
      cancelledPaiseDelta: bill.netPaise,
      paymentMode: bill.paymentMode,
      paymentModePaiseDelta: -bill.receivedPaise,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "bill.cancelled",
      targetTable: "bills",
      targetId: billId,
      summary: `Cancelled bill ${bill.billNo}: ${trimmedReason}`,
      metadata: {
        uhid: bill.patientSnapshot.uhid,
        billNo: bill.billNo,
        amountPaise: bill.netPaise,
        reason: trimmedReason,
        via: "front_desk",
      },
    });

    return { cancelled: true };
  },
});
