import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { normalizeIndianMobile } from "./lib/constants";
import { orderStatusValidator, serviceDepartmentValidator } from "./schema";

const WORKLIST_READ_ROLES = ["lab", "doctor", "admin"] as const;
const NON_SPECIMEN_DEPARTMENTS = new Set(["radiology", "procedure"]);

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
 * Bounded per-status counts for the Worklist buckets (`Now` / `Waiting` / `Done`)
 * backed by `by_businessDate_status` / `by_businessDate_dept_status` indexes.
 * Avoids client-side slicing over a single 50-row page.
 */
export const getWorklistCounts = query({
  args: {
    businessDate: v.string(),
    department: v.optional(serviceDepartmentValidator),
  },
  handler: async (ctx, { businessDate, department }) => {
    await requireRole(ctx, WORKLIST_READ_ROLES);
    const CAP = 100;

    async function countStatus(
      status:
        | "pending_sample"
        | "sample_collected"
        | "draft_entered"
        | "signed_off"
        | "cancelled"
    ) {
      const rows =
        department !== undefined
          ? await ctx.db
              .query("orders")
              .withIndex("by_businessDate_dept_status", (q) =>
                q
                  .eq("businessDate", businessDate)
                  .eq("department", department)
                  .eq("status", status)
              )
              .take(CAP + 1)
          : await ctx.db
              .query("orders")
              .withIndex("by_businessDate_status", (q) =>
                q.eq("businessDate", businessDate).eq("status", status)
              )
              .take(CAP + 1);
      return {
        count: Math.min(rows.length, CAP),
        capped: rows.length > CAP,
      };
    }

    const [waiting, collected, draft, signed, cancelled] = await Promise.all([
      countStatus("pending_sample"),
      countStatus("sample_collected"),
      countStatus("draft_entered"),
      countStatus("signed_off"),
      countStatus("cancelled"),
    ]);

    return {
      now: collected.count + draft.count,
      nowCapped: collected.capped || draft.capped,
      waiting: waiting.count,
      waitingCapped: waiting.capped,
      done: signed.count + cancelled.count,
      doneCapped: signed.capped || cancelled.capped,
    };
  },
});

/**
 * Bounded cross-date search for the Worklist (Lab No exact, UHID exact,
 * normalized 10-digit mobile, or active patient name search).
 */
export const searchWorklist = query({
  args: {
    term: v.string(),
    businessDate: v.optional(v.string()),
  },
  handler: async (ctx, { term, businessDate }) => {
    await requireRole(ctx, WORKLIST_READ_ROLES);
    const trimmed = term.trim();
    if (trimmed.length < 2) {
      return [];
    }

    const upper = trimmed.toUpperCase();
    const lower = trimmed.toLowerCase();

    if (/^LAB-\d/.test(upper)) {
      return await ctx.db
        .query("orders")
        .withIndex("by_labNo", (q) => q.eq("labNo", upper))
        .take(25);
    }

    if (/^OPD-\d/.test(upper)) {
      const patient = await ctx.db
        .query("patients")
        .withIndex("by_uhid", (q) => q.eq("uhid", upper))
        .unique();
      if (patient === null) return [];
      return await ctx.db
        .query("orders")
        .withIndex("by_patient_createdAt", (q) => q.eq("patientId", patient._id))
        .order("desc")
        .take(25);
    }

    const mobile = normalizeIndianMobile(trimmed);
    let matchedPatients: Doc<"patients">[] = [];
    if (/^\d{10}$/.test(mobile)) {
      matchedPatients = await ctx.db
        .query("patients")
        .withIndex("by_mobile", (q) =>
          q.eq("mobile", mobile).eq("isActive", true)
        )
        .take(10);
    } else {
      matchedPatients = await ctx.db
        .query("patients")
        .withSearchIndex("search_patients", (q) =>
          q.search("searchText", trimmed).eq("isActive", true)
        )
        .take(8);
    }

    const collected: Doc<"orders">[] = [];
    const seenIds = new Set<string>();
    for (const patient of matchedPatients) {
      const patientOrders = await ctx.db
        .query("orders")
        .withIndex("by_patient_createdAt", (q) => q.eq("patientId", patient._id))
        .order("desc")
        .take(10);
      for (const ord of patientOrders) {
        if (!seenIds.has(ord._id)) {
          seenIds.add(ord._id);
          collected.push(ord);
        }
      }
    }

    // Bounded test-name/code match across the selected IST date when searching by test name (e.g., "CBC", "Ultrasound").
    if (businessDate && collected.length < 25) {
      const dayOrders = await ctx.db
        .query("orders")
        .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
        .order("desc")
        .take(100);
      for (const ord of dayOrders) {
        if (seenIds.has(ord._id)) continue;
        if (
          ord.serviceName.toLowerCase().includes(lower) ||
          ord.serviceCode.toLowerCase().includes(lower) ||
          (ord.sampleType?.toLowerCase().includes(lower) ?? false)
        ) {
          seenIds.add(ord._id);
          collected.push(ord);
        }
      }
    }

    collected.sort((a, b) => b.createdAt - a.createdAt);
    return collected.slice(0, 25);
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
    const actor = await requireRole(ctx, WORKLIST_READ_ROLES);
    const order = await ctx.db.get("orders", orderId);
    if (order === null) {
      throw new ConvexError("ORDER_NOT_FOUND");
    }
    const isNonSpecimen = NON_SPECIMEN_DEPARTMENTS.has(order.department);
    if (actor.role === "doctor" && !isNonSpecimen) {
      throw new ConvexError("FORBIDDEN");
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
    const actor = await requireRole(ctx, ["lab", "admin"]);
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
