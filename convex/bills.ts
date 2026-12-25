import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { formatPatientAgeLabel } from "./lib/constants";
import { applyDailyCounterDelta } from "./lib/counters";
import { compactDateKey, toIstBusinessDate } from "./lib/dates";
import { assertNonNegativePaise, computeLineAmounts } from "./lib/money";
import { formatBillNo, formatLabNo, nextSequence } from "./lib/sequences";
import {
  breakdownFromPayment,
  negateBreakdown,
  resolvePaymentLegsAndBreakdown,
} from "./lib/payments";
import {
  paymentLegValidator,
  paymentModeValidator,
  type ServiceDepartment,
} from "./schema";

const FRONT_DESK_ROLES = ["reception", "admin"] as const;
const MAX_ORDERS_PER_BILL = 50;

export const getById = query({
  args: {
    billId: v.id("bills"),
  },
  handler: async (ctx, { billId }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    const bill = await ctx.db.get("bills", billId);
    if (bill === null) return null;
    if (bill.createdByName) return bill;
    const creator = await ctx.db.get("users", bill.createdBy);
    return {
      ...bill,
      createdByName: creator?.name,
    };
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
 * - Checks idempotency key BEFORE allocating sequence numbers or spawning orders
 * - Recomputes every line price strictly from server `services`/`packages` docs
 * - Generates `BILL-YYYYMMDD-NNNN` and conditional `LAB-YYYYMMDD-NNN`
 * - Spawns 1 `orders` row per reportable service (expanding packages) sharing `labNo`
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
    paymentLegs: v.optional(v.array(paymentLegValidator)),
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

    // 1. Idempotency check BEFORE sequence allocation and order spawning.
    const existing = await ctx.db
      .query("bills")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idemKey))
      .unique();
    if (existing !== null) {
      if (existing.patientId !== args.patientId) {
        throw new ConvexError("IDEMPOTENCY_KEY_CONFLICT");
      }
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
    if (args.items.length > 100) {
      throw new ConvexError("Too many line items on one bill (maximum 100).");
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

    const orderSpecs: Array<{
      serviceId: Id<"services">;
      serviceCode: string;
      serviceName: string;
      department: ServiceDepartment;
      sampleType?: string;
    }> = [];

    let grossPaise = 0;
    let totalLineDiscountPaise = 0;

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
          for (let q = 0; q < item.quantity; q++) {
            orderSpecs.push({
              serviceId: service._id,
              serviceCode: service.code,
              serviceName: service.name,
              department: service.department,
              sampleType: service.sampleType,
            });
          }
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
        if (includedDocs.some((doc) => doc === null || !doc.isActive)) {
          throw new ConvexError(
            `Package "${pkg.name}" includes an inactive test. Update the package in Admin > Services before billing.`
          );
        }
        const presentDocs = includedDocs.filter(
          (doc): doc is NonNullable<typeof doc> => doc !== null && doc.isActive
        );
        const includedServices = presentDocs.map((doc) => ({
          code: doc.code,
          name: doc.name,
        }));
        const pkgRequiresReport = presentDocs.some((doc) => doc.requiresReport);
        for (const doc of presentDocs) {
          if (doc.requiresReport) {
            for (let q = 0; q < item.quantity; q++) {
              orderSpecs.push({
                serviceId: doc._id,
                serviceCode: doc.code,
                serviceName: doc.name,
                department: doc.department,
                sampleType: doc.sampleType,
              });
            }
          }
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

    if (orderSpecs.length > MAX_ORDERS_PER_BILL) {
      throw new ConvexError(
        `A single bill can include at most ${MAX_ORDERS_PER_BILL} reportable test orders. Split into separate bills.`
      );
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
    const { paymentLegs, breakdown: paymentModeBreakdown } =
      resolvePaymentLegsAndBreakdown(
        args.paymentMode,
        receivedPaise,
        args.paymentLegs
      );

    const now = Date.now();
    const businessDate = toIstBusinessDate(now);
    const dateKey = compactDateKey(businessDate);
    const billSeq = await nextSequence(ctx, `BILL:${dateKey}`);
    const billNo = formatBillNo(dateKey, billSeq);

    let labNo: string | undefined;
    if (orderSpecs.length > 0) {
      const labSeq = await nextSequence(ctx, `LAB:${dateKey}`);
      labNo = formatLabNo(dateKey, labSeq);
    }

    const ageLabel = formatPatientAgeLabel(patient);
    const billId = await ctx.db.insert("bills", {
      billNo,
      labNo,
      patientId: patient._id,
      patientSnapshot: {
        uhid: patient.uhid,
        fullName: patient.fullName,
        mobile: patient.mobile,
        ageLabel,
        gender: patient.gender,
      },
      businessDate,
      items: resolvedItems,
      grossPaise,
      discountPaise: totalDiscountPaise,
      hasDiscount: totalDiscountPaise > 0,
      discountCategory: args.discountCategory?.trim() || undefined,
      discountApprover: args.discountApprover?.trim() || undefined,
      homeCollector: args.homeCollector?.trim() || undefined,
      remarks: args.remarks?.trim() || undefined,
      netPaise,
      receivedPaise,
      duePaise,
      paymentMode: args.paymentMode,
      paymentRef: args.paymentRef?.trim() || undefined,
      paymentLegs,
      hideDiscountOnPrint: args.hideDiscountOnPrint ?? false,
      packagePrintMode: args.packagePrintMode ?? "summary",
      status,
      version: 1,
      idempotencyKey: idemKey,
      createdBy: actor._id,
      createdByName: actor.name,
      createdAt: now,
      updatedAt: now,
    });

    // 2. Spawn 1 order per reportable service (sharing labNo).
    // Radiology and procedure orders require no phlebotomy/specimen collection, so start them ready for reporting.
    if (labNo !== undefined) {
      for (const spec of orderSpecs) {
        const skipsSampleCollection =
          spec.department === "radiology" || spec.department === "procedure";
        await ctx.db.insert("orders", {
          billId,
          billNo,
          labNo,
          patientId: patient._id,
          patientSnapshot: {
            uhid: patient.uhid,
            fullName: patient.fullName,
            ageLabel,
            gender: patient.gender,
            mobile: patient.mobile,
            referredBy: patient.referredBy,
          },
          serviceId: spec.serviceId,
          serviceCode: spec.serviceCode,
          serviceName: spec.serviceName,
          department: spec.department,
          sampleType: spec.sampleType,
          businessDate,
          status: skipsSampleCollection ? "sample_collected" : "pending_sample",
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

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
      paymentModeBreakdown,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "bill.created",
      targetTable: "bills",
      targetId: billId,
      summary: `Created bill ${billNo} for ${patient.fullName} (${patient.uhid})${labNo ? ` · ${orderSpecs.length} order${orderSpecs.length === 1 ? "" : "s"}` : ""}`,
      metadata: {
        uhid: patient.uhid,
        billNo,
        labNo,
        amountPaise: netPaise,
        via: "front_desk",
      },
    });

    return { billId, billNo, labNo, replayed: false };
  },
});

/**
 * Soft-cancels a bill (Rule 7: never delete bills), cancels linked non-signed orders,
 * and reverses patient dues + dailyCounters.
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

    // Check linked orders before mutating anything (fail closed if truncated).
    const linkedOrders = await ctx.db
      .query("orders")
      .withIndex("by_billId", (q) => q.eq("billId", billId))
      .take(101);

    if (linkedOrders.length > 100) {
      throw new ConvexError(
        "This bill has too many linked orders to cancel automatically. Contact admin."
      );
    }

    if (linkedOrders.some((order) => order.status === "signed_off")) {
      throw new ConvexError("CANNOT_CANCEL_SIGNED_BILL");
    }

    const dueSettlements = await ctx.db
      .query("duePayments")
      .withIndex("by_billId", (q) => q.eq("billId", billId))
      .take(1);
    if (dueSettlements.length > 0) {
      throw new ConvexError("CANNOT_CANCEL_BILL_WITH_DUE_PAYMENTS");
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

    let cancelledOrders = 0;
    for (const order of linkedOrders) {
      if (order.status !== "cancelled") {
        await ctx.db.patch("orders", order._id, {
          status: "cancelled",
          version: order.version + 1,
          updatedAt: now,
        });
        cancelledOrders += 1;
      }
    }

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
      paymentModeBreakdown: negateBreakdown(
        breakdownFromPayment(
          bill.paymentMode,
          bill.receivedPaise,
          bill.paymentLegs
        )
      ),
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "bill.cancelled",
      targetTable: "bills",
      targetId: billId,
      summary: `Cancelled bill ${bill.billNo} (${cancelledOrders} order${cancelledOrders === 1 ? "" : "s"} cancelled): ${trimmedReason}`,
      metadata: {
        uhid: bill.patientSnapshot.uhid,
        billNo: bill.billNo,
        labNo: bill.labNo,
        amountPaise: bill.netPaise,
        reason: trimmedReason,
        via: "front_desk",
      },
    });

    return { cancelled: true, cancelledOrders };
  },
});
