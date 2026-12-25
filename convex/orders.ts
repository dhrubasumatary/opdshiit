import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { normalizeIndianMobile } from "./lib/constants";
import { orderStatusValidator, serviceDepartmentValidator, type ServiceDepartment } from "./schema";

const WORKLIST_READ_ROLES = ["lab", "doctor", "admin"] as const;
const FRONT_DESK_ROLES = ["reception", "admin"] as const;
const ALL_STAFF_ROLES = ["admin", "reception", "lab", "doctor"] as const;
const NON_SPECIMEN_DEPARTMENTS = new Set(["radiology", "procedure"]);

export type CaseFilter =
  | "all"
  | "to_collect"
  | "to_sign"
  | "drafts_only"
  | "signed";

/**
 * Unified 1-list case-grouped Worklist query (`labNo` grouping).
 * Replaces 5 separate paginated status queries and eliminates duplicate package rows.
 */
export const listCases = query({
  args: {
    businessDate: v.string(),
    includePriorOpen: v.optional(v.boolean()),
    filter: v.optional(
      v.union(
        v.literal("all"),
        v.literal("to_collect"),
        v.literal("to_sign"),
        v.literal("drafts_only"),
        v.literal("signed")
      )
    ),
    department: v.optional(serviceDepartmentValidator),
    showCancelled: v.optional(v.boolean()),
    searchTerm: v.optional(v.string()),
  },
  handler: async (
    ctx,
    {
      businessDate,
      includePriorOpen = false,
      filter = "all",
      department,
      showCancelled = false,
      searchTerm,
    }
  ) => {
    await requireRole(ctx, WORKLIST_READ_ROLES);
    const trimmed = searchTerm?.trim() ?? "";

    let rawOrders: Doc<"orders">[];
    if (trimmed.length >= 2) {
      const upper = trimmed.toUpperCase();
      const lower = trimmed.toLowerCase();
      if (/^LAB-\d/.test(upper)) {
        rawOrders = await ctx.db
          .query("orders")
          .withIndex("by_labNo", (q) => q.eq("labNo", upper))
          .take(50);
      } else if (/^OPD-\d/.test(upper)) {
        const patient = await ctx.db
          .query("patients")
          .withIndex("by_uhid", (q) => q.eq("uhid", upper))
          .unique();
        rawOrders =
          patient === null
            ? []
            : await ctx.db
                .query("orders")
                .withIndex("by_patient_createdAt", (q) =>
                  q.eq("patientId", patient._id)
                )
                .order("desc")
                .take(50);
      } else {
        const mobile = normalizeIndianMobile(trimmed);
        const matchedPatients = /^\d{10}$/.test(mobile)
          ? await ctx.db
              .query("patients")
              .withIndex("by_mobile", (q) =>
                q.eq("mobile", mobile).eq("isActive", true)
              )
              .take(10)
          : await ctx.db
              .query("patients")
              .withSearchIndex("search_patients", (q) =>
                q.search("searchText", trimmed).eq("isActive", true)
              )
              .take(8);

        const seen = new Set<string>();
        rawOrders = [];
        for (const p of matchedPatients) {
          const pOrders = await ctx.db
            .query("orders")
            .withIndex("by_patient_createdAt", (q) => q.eq("patientId", p._id))
            .order("desc")
            .take(20);
          for (const o of pOrders) {
            if (!seen.has(o._id)) {
              seen.add(o._id);
              rawOrders.push(o);
            }
          }
        }

        if (rawOrders.length < 50) {
          const dayOrders = await ctx.db
            .query("orders")
            .withIndex("by_businessDate", (q) =>
              q.eq("businessDate", businessDate)
            )
            .order("desc")
            .take(200);
          for (const o of dayOrders) {
            if (seen.has(o._id)) continue;
            if (
              o.serviceName.toLowerCase().includes(lower) ||
              o.serviceCode.toLowerCase().includes(lower) ||
              (o.sampleType?.toLowerCase().includes(lower) ?? false)
            ) {
              seen.add(o._id);
              rawOrders.push(o);
            }
          }
        }
      }
    } else if (includePriorOpen) {
      const openStatuses = [
        "pending_sample",
        "sample_collected",
        "draft_entered",
      ] as const;
      const buckets = await Promise.all(
        openStatuses.map((status) =>
          ctx.db
            .query("orders")
            .withIndex("by_status_businessDate", (q) =>
              q.eq("status", status).lte("businessDate", businessDate)
            )
            .order("desc")
            .take(100)
        )
      );
      const openOrders = buckets.flat();
      // Hydrate full sibling groups per labNo so signed/cancelled counts stay accurate.
      const uniqueLabNos = Array.from(new Set(openOrders.map((o) => o.labNo)));
      const labGroups = await Promise.all(
        uniqueLabNos.map((lab) =>
          ctx.db
            .query("orders")
            .withIndex("by_labNo", (q) => q.eq("labNo", lab))
            .take(50)
        )
      );
      rawOrders = labGroups.flat();
    } else if (department !== undefined) {
      rawOrders = await ctx.db
        .query("orders")
        .withIndex("by_businessDate_dept", (q) =>
          q.eq("businessDate", businessDate).eq("department", department)
        )
        .order("desc")
        .take(250);
    } else {
      rawOrders = await ctx.db
        .query("orders")
        .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
        .order("desc")
        .take(250);
    }

    const byLab = new Map<string, Doc<"orders">[]>();
    for (const order of rawOrders) {
      if (department !== undefined && order.department !== department) continue;
      const list = byLab.get(order.labNo);
      if (list) {
        list.push(order);
      } else {
        byLab.set(order.labNo, [order]);
      }
    }

    const cases = Array.from(byLab.entries()).map(([labNo, orders]) => {
      orders.sort((a, b) => {
        const d = a.department.localeCompare(b.department);
        if (d !== 0) return d;
        return a.serviceName.localeCompare(b.serviceName);
      });

      const active = orders.filter((o) => o.status !== "cancelled");
      const pendingCount = active.filter(
        (o) => o.status === "pending_sample"
      ).length;
      const collectedCount = active.filter(
        (o) => o.status === "sample_collected"
      ).length;
      const draftCount = active.filter(
        (o) => o.status === "draft_entered"
      ).length;
      const signedCount = active.filter(
        (o) => o.status === "signed_off"
      ).length;
      const cancelledCount = orders.length - active.length;
      const totalActive = active.length;

      const isAllCancelled = totalActive === 0;
      const isAllSigned = totalActive > 0 && signedCount === totalActive;
      const hasPendingSample = pendingCount > 0;
      const hasToSign = collectedCount > 0 || draftCount > 0;

      const departments = Array.from(
        new Set(orders.map((o) => o.department))
      ) as ServiceDepartment[];

      const newestAt = Math.max(...orders.map((o) => o.createdAt));
      const firstOrder = orders[0];

      return {
        labNo,
        billNo: firstOrder.billNo,
        billId: firstOrder.billId,
        patientId: firstOrder.patientId,
        patientSnapshot: firstOrder.patientSnapshot,
        businessDate: firstOrder.businessDate,
        createdAt: newestAt,
        totalActive,
        totalAll: orders.length,
        pendingCount,
        collectedCount,
        draftCount,
        signedCount,
        cancelledCount,
        isAllCancelled,
        isAllSigned,
        hasPendingSample,
        hasToSign,
        departments,
        orders: orders.map((o) => ({
          _id: o._id,
          serviceCode: o.serviceCode,
          serviceName: o.serviceName,
          department: o.department,
          status: o.status,
          version: o.version,
          sampleType: o.sampleType,
        })),
      };
    });

    cases.sort((a, b) => {
      const diff = b.createdAt - a.createdAt;
      if (diff !== 0) return diff;
      return b.labNo.localeCompare(a.labNo);
    });

    let priorDayOpenCases = 0;
    if (trimmed.length < 2) {
      const priorOpenBuckets = await Promise.all(
        (["pending_sample", "sample_collected", "draft_entered"] as const).map(
          (status) =>
            ctx.db
              .query("orders")
              .withIndex("by_status_businessDate", (q) =>
                q.eq("status", status).lt("businessDate", businessDate)
              )
              .take(100)
        )
      );
      priorDayOpenCases = new Set(
        priorOpenBuckets.flat().map((o) => o.labNo)
      ).size;
    }

    const nonCancelledCases = cases.filter((c) => !c.isAllCancelled);
    const counts = {
      all: nonCancelledCases.length,
      toCollect: nonCancelledCases.filter((c) => c.hasPendingSample).length,
      toSign: nonCancelledCases.filter((c) => c.hasToSign).length,
      draftsOnly: nonCancelledCases.filter((c) => c.draftCount > 0).length,
      signed: nonCancelledCases.filter((c) => c.isAllSigned).length,
      cancelled: cases.filter((c) => c.isAllCancelled).length,
    };

    const filtered = cases.filter((c) => {
      if (c.isAllCancelled) return showCancelled;
      switch (filter) {
        case "to_collect":
          return c.hasPendingSample;
        case "to_sign":
          return c.hasToSign;
        case "drafts_only":
          return c.draftCount > 0;
        case "signed":
          return c.isAllSigned;
        case "all":
        default:
          return true;
      }
    });

    return {
      cases: filtered,
      counts,
      priorDayOpenCases,
      capped: rawOrders.length >= 250,
    };
  },
});

/**
 * Reception-safe progress summary for bills (`2/4 signed`). Never returns draft content.
 */
export const getBillReportSummaries = query({
  args: {
    labNos: v.array(v.string()),
  },
  handler: async (ctx, { labNos }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    const unique = Array.from(new Set(labNos.filter(Boolean))).slice(0, 25);
    const entries = await Promise.all(
      unique.map(async (labNo) => {
        const orders = await ctx.db
          .query("orders")
          .withIndex("by_labNo", (q) => q.eq("labNo", labNo))
          .take(50);
        const active = orders.filter((o) => o.status !== "cancelled");
        const signed = active.filter((o) => o.status === "signed_off").length;
        const draft = active.filter((o) => o.status === "draft_entered").length;
        const pendingSample = active.filter(
          (o) => o.status === "pending_sample"
        ).length;
        const sampleCollected = active.filter(
          (o) => o.status === "sample_collected"
        ).length;
        const hasOnlyDirectOrders =
          active.length > 0 &&
          active.every((o) => NON_SPECIMEN_DEPARTMENTS.has(o.department));
        return [
          labNo,
          {
            total: active.length,
            signed,
            draft,
            pending: pendingSample + sampleCollected,
            pendingSample,
            sampleCollected,
            hasOnlyDirectOrders,
            cancelled: orders.length - active.length,
          },
        ] as const;
      })
    );
    return Object.fromEntries(entries);
  },
});

/**
 * Live aggregate counts for the 4-stage onboarding WorkflowStrip.
 * Safe for all active staff roles — returns counts only, never patient PHI.
 */
export const getPipelineSnapshot = query({
  args: {
    businessDate: v.string(),
  },
  handler: async (ctx, { businessDate }) => {
    await requireRole(ctx, ALL_STAFF_ROLES);

    const [counter, dayOrders] = await Promise.all([
      ctx.db
        .query("dailyCounters")
        .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
        .unique(),
      ctx.db
        .query("orders")
        .withIndex("by_businessDate", (q) => q.eq("businessDate", businessDate))
        .order("desc")
        .take(200),
    ]);

    const byLab = new Map<string, Doc<"orders">[]>();
    for (const order of dayOrders) {
      if (order.status === "cancelled") continue;
      const list = byLab.get(order.labNo);
      if (list) list.push(order);
      else byLab.set(order.labNo, [order]);
    }

    let toCollect = 0;
    let inProgress = 0;
    let awaitingSign = 0;
    let signedReady = 0;

    for (const orders of byLab.values()) {
      const hasPending = orders.some((o) => o.status === "pending_sample");
      const hasCollected = orders.some((o) => o.status === "sample_collected");
      const hasDraft = orders.some((o) => o.status === "draft_entered");
      const allSigned = orders.every((o) => o.status === "signed_off");

      if (allSigned) {
        signedReady += 1;
      } else {
        if (hasPending) toCollect += 1;
        if (hasCollected) inProgress += 1;
        if (hasDraft) awaitingSign += 1;
      }
    }

    return {
      billedToday: counter?.billCount ?? 0,
      duePaise: counter?.duePaise ?? 0,
      toCollect,
      inProgress,
      awaitingSign,
      signedReady,
      capped: dayOrders.length >= 200,
    };
  },
});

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
    const normalizedLabNo = labNo.trim().toUpperCase();
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_labNo", (q) => q.eq("labNo", normalizedLabNo))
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
