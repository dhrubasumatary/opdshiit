import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { orderStatusValidator, serviceDepartmentValidator } from "./schema";

const WORKLIST_READ_ROLES = ["lab", "doctor", "admin"] as const;
const SAMPLE_COLLECT_ROLES = ["lab", "admin"] as const;

/**
 * Single unified Worklist query (paginated, index-backed, no unbounded `.collect()`).
 * Pass `businessDate` in IST (`YYYY-MM-DD`) from the client.
 */
export const listWorklist = query({
  args: {
    businessDate: v.string(),
    status: v.optional(orderStatusValidator),
    department: v.optional(serviceDepartmentValidator),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { businessDate, status, department, paginationOpts }) => {
    await requireRole(ctx, WORKLIST_READ_ROLES);

    if (department !== undefined && status !== undefined) {
      return await ctx.db
        .query("orders")
        .withIndex("by_businessDate_dept_status", (q) =>
          q
            .eq("businessDate", businessDate)
            .eq("department", department)
            .eq("status", status)
        )
        .order("desc")
        .paginate(paginationOpts);
    }

    if (department !== undefined) {
      return await ctx.db
        .query("orders")
        .withIndex("by_businessDate_dept", (q) =>
          q.eq("businessDate", businessDate).eq("department", department)
        )
        .order("desc")
        .paginate(paginationOpts);
    }

    if (status !== undefined) {
      return await ctx.db
        .query("orders")
        .withIndex("by_businessDate_status", (q) =>
          q.eq("businessDate", businessDate).eq("status", status)
        )
        .order("desc")
        .paginate(paginationOpts);
    }

    return await ctx.db
      .query("orders")
      .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
      .order("desc")
      .paginate(paginationOpts);
  },
});

/**
 * Bounded sibling-tests lookup sharing one `labNo` (used in Result Entry).
 */
export const listByLabNo = query({
  args: {
    labNo: v.string(),
  },
  handler: async (ctx, { labNo }) => {
    await requireRole(ctx, WORKLIST_READ_ROLES);
    return await ctx.db
      .query("orders")
      .withIndex("by_labNo", (q) => q.eq("labNo", labNo))
      .take(50);
  },
});

export const getById = query({
  args: {
    orderId: v.id("orders"),
  },
  handler: async (ctx, { orderId }) => {
    await requireRole(ctx, WORKLIST_READ_ROLES);
    return await ctx.db.get("orders", orderId);
  },
});

/**
 * Marks a single `pending_sample` order as `sample_collected`.
 */
export const collectSample = mutation({
  args: {
    orderId: v.id("orders"),
    expectedVersion: v.number(),
  },
  handler: async (ctx, { orderId, expectedVersion }) => {
    const actor = await requireRole(ctx, SAMPLE_COLLECT_ROLES);
    const order = await ctx.db.get("orders", orderId);
    if (order === null) {
      throw new ConvexError("ORDER_NOT_FOUND");
    }
    if (order.version !== expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (order.status !== "pending_sample") {
      throw new ConvexError("INVALID_ORDER_TRANSITION");
    }

    const now = Date.now();
    const nextVersion = order.version + 1;
    await ctx.db.patch("orders", orderId, {
      status: "sample_collected",
      sampleCollectedAt: now,
      sampleCollectedBy: actor._id,
      sampleCollectedByName: actor.name,
      version: nextVersion,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "order.sample_collected",
      targetTable: "orders",
      targetId: orderId,
      summary: `Collected sample for ${order.serviceCode} (${order.labNo})`,
      metadata: {
        uhid: order.patientSnapshot.uhid,
        billNo: order.billNo,
        labNo: order.labNo,
        serviceCode: order.serviceCode,
        via: "worklist",
      },
    });

    return { version: nextVersion, sampleCollectedAt: now };
  },
});

/**
 * Marks all `pending_sample` orders on a given `labNo` as `sample_collected` atomically.
 */
export const collectLabSamples = mutation({
  args: {
    labNo: v.string(),
  },
  handler: async (ctx, { labNo }) => {
    const actor = await requireRole(ctx, SAMPLE_COLLECT_ROLES);
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_labNo", (q) => q.eq("labNo", labNo))
      .take(50);

    const pending = orders.filter((order) => order.status === "pending_sample");
    if (pending.length === 0) {
      return { collectedCount: 0 };
    }

    const now = Date.now();
    for (const order of pending) {
      await ctx.db.patch("orders", order._id, {
        status: "sample_collected",
        sampleCollectedAt: now,
        sampleCollectedBy: actor._id,
        sampleCollectedByName: actor.name,
        version: order.version + 1,
        updatedAt: now,
      });
    }

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "order.lab_samples_collected",
      targetTable: "orders",
      targetId: pending[0]._id,
      summary: `Collected ${pending.length} sample${pending.length === 1 ? "" : "s"} for ${labNo}`,
      metadata: {
        uhid: pending[0].patientSnapshot.uhid,
        billNo: pending[0].billNo,
        labNo,
        via: "worklist",
      },
    });

    return { collectedCount: pending.length };
  },
});
