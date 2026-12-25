import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireDoctorForSignOff, requireRole } from "./lib/auth";
import {
  hasFilledStructuredResult,
  hasMeaningfulHtmlContent,
  sanitizeReportHtml,
} from "./lib/html";

const REPORT_VIEW_ROLES = ["lab", "doctor", "admin"] as const;
const FRONT_DESK_ROLES = ["reception", "admin"] as const;
const DRAFT_EDIT_ROLES = ["lab", "doctor"] as const;

/**
 * Loads an order and all its immutable/draft report versions (newest first).
 */
export const getByOrder = query({
  args: {
    orderId: v.id("orders"),
  },
  handler: async (ctx, { orderId }) => {
    await requireRole(ctx, REPORT_VIEW_ROLES);
    const order = await ctx.db.get("orders", orderId);
    if (order === null) {
      return null;
    }
    const versions = await ctx.db
      .query("reportVersions")
      .withIndex("by_order_version", (q) => q.eq("orderId", orderId))
      .order("desc")
      .take(50);

    return {
      order,
      versions,
      latestVersion: versions[0] ?? null,
    };
  },
});

/**
 * Loads all non-cancelled orders sharing a `labNo` together with each order's
 * latest saved report version, enabling single-click consolidated A4 packet printing.
 */
export const getLabPacket = query({
  args: {
    labNo: v.string(),
  },
  handler: async (ctx, { labNo }) => {
    await requireRole(ctx, REPORT_VIEW_ROLES);
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_labNo", (q) => q.eq("labNo", labNo))
      .take(50);

    const activeOrders = orders
      .filter((order) => order.status !== "cancelled")
      .sort((a, b) => {
        const deptCmp = a.department.localeCompare(b.department);
        if (deptCmp !== 0) return deptCmp;
        return a.serviceName.localeCompare(b.serviceName);
      });

    const items = await Promise.all(
      activeOrders.map(async (order) => {
        const versions = await ctx.db
          .query("reportVersions")
          .withIndex("by_order_version", (q) => q.eq("orderId", order._id))
          .order("desc")
          .take(20);
        const latestVersion = versions[0] ?? null;
        const firstSigned = [...versions]
          .reverse()
          .find((ver) => ver.status === "signed_off" && !ver.isAmendment);
        return {
          order,
          latestVersion,
          originalSignedAt: firstSigned?.signedOffAt,
        };
      })
    );

    return items.filter((item) => item.latestVersion !== null);
  },
});

/**
 * Reception-safe read-only packet containing ONLY `signed_off` latest versions.
 * Never returns draft versions, unsigned orders, or unverified text.
 */
export const getSignedLabPacketForReceipt = query({
  args: {
    labNo: v.string(),
  },
  handler: async (ctx, { labNo }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_labNo", (q) => q.eq("labNo", labNo))
      .take(50);

    const signedOrders = orders
      .filter((order) => order.status === "signed_off")
      .sort((a, b) => {
        const deptCmp = a.department.localeCompare(b.department);
        if (deptCmp !== 0) return deptCmp;
        return a.serviceName.localeCompare(b.serviceName);
      });

    const items = await Promise.all(
      signedOrders.map(async (order) => {
        const versions = await ctx.db
          .query("reportVersions")
          .withIndex("by_order_version", (q) => q.eq("orderId", order._id))
          .order("desc")
          .take(20);
        const latestSigned =
          versions.find((ver) => ver.status === "signed_off") ?? null;
        const firstSigned = [...versions]
          .reverse()
          .find((ver) => ver.status === "signed_off" && !ver.isAmendment);
        return {
          order,
          latestVersion: latestSigned,
          originalSignedAt: firstSigned?.signedOffAt,
        };
      })
    );

    return items.filter(
      (item): item is {
        order: typeof item.order;
        latestVersion: NonNullable<typeof item.latestVersion>;
        originalSignedAt: typeof item.originalSignedAt;
      } => item.latestVersion !== null
    );
  },
});

/**
 * Saves or updates a draft report (`lab` and `doctor` only; `admin` is read-only).
 * Cannot edit once `order.status === "signed_off"`.
 */
export const saveDraft = mutation({
  args: {
    orderId: v.id("orders"),
    expectedVersion: v.number(),
    contentHtml: v.string(),
    templateCode: v.optional(v.string()),
    unverifiedOcrRowIds: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    { orderId, expectedVersion, contentHtml, templateCode, unverifiedOcrRowIds }
  ) => {
    const actor = await requireRole(ctx, DRAFT_EDIT_ROLES);
    const order = await ctx.db.get("orders", orderId);
    if (order === null) {
      throw new ConvexError("ORDER_NOT_FOUND");
    }
    if (order.version !== expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    // Relax phlebotomy hard gate so techs/doctors can enter drafts even before clicking Sample taken.
    if (
      order.status !== "pending_sample" &&
      order.status !== "sample_collected" &&
      order.status !== "draft_entered"
    ) {
      throw new ConvexError("INVALID_ORDER_TRANSITION");
    }

    const sanitized = sanitizeReportHtml(contentHtml);
    if (!hasMeaningfulHtmlContent(sanitized)) {
      throw new ConvexError("Report content cannot be empty.");
    }
    if (!hasFilledStructuredResult(sanitized)) {
      throw new ConvexError("Enter at least one result value before saving.");
    }
    const cleanUnverified = unverifiedOcrRowIds
      ? Array.from(new Set(unverifiedOcrRowIds.map((id) => id.trim()).filter(Boolean))).slice(0, 100)
      : undefined;

    const now = Date.now();
    const latest = await ctx.db
      .query("reportVersions")
      .withIndex("by_order_version", (q) => q.eq("orderId", orderId))
      .order("desc")
      .first();

    let reportVersionId;
    let versionNumber;

    if (latest !== null && latest.status === "draft") {
      await ctx.db.patch("reportVersions", latest._id, {
        contentHtml: sanitized,
        templateCode: templateCode?.trim().toUpperCase() || latest.templateCode,
        unverifiedOcrRowIds:
          cleanUnverified !== undefined ? cleanUnverified : latest.unverifiedOcrRowIds,
        enteredBy: actor._id,
        enteredByName: actor.name,
        enteredAt: now,
      });
      reportVersionId = latest._id;
      versionNumber = latest.versionNumber;
    } else {
      versionNumber = latest ? latest.versionNumber + 1 : 1;
      reportVersionId = await ctx.db.insert("reportVersions", {
        orderId,
        versionNumber,
        previousVersionId: latest?._id,
        status: "draft",
        isAmendment: false,
        templateCode: templateCode?.trim().toUpperCase() || undefined,
        contentHtml: sanitized,
        unverifiedOcrRowIds: cleanUnverified,
        enteredBy: actor._id,
        enteredByName: actor.name,
        enteredAt: now,
      });
    }

    const nextOrderVersion = order.version + 1;
    await ctx.db.patch("orders", orderId, {
      status: "draft_entered",
      version: nextOrderVersion,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "report.draft_saved",
      targetTable: "reportVersions",
      targetId: reportVersionId,
      summary: `Saved draft v${versionNumber} for ${order.serviceCode} (${order.labNo})`,
      metadata: {
        uhid: order.patientSnapshot.uhid,
        billNo: order.billNo,
        labNo: order.labNo,
        serviceCode: order.serviceCode,
        templateCode: templateCode?.trim().toUpperCase() || undefined,
        via: "result_entry",
      },
    });

    return { reportVersionId, versionNumber, orderVersion: nextOrderVersion };
  },
});

/**
 * Doctor-only sign-off (`requireDoctorForSignOff` hard-blocks admin, lab, reception).
 * Locks the draft report version to immutable `signed_off` and snapshots doctor credentials.
 */
export const signOff = mutation({
  args: {
    orderId: v.id("orders"),
    expectedVersion: v.number(),
    contentHtml: v.optional(v.string()),
    templateCode: v.optional(v.string()),
    unverifiedOcrRowIds: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    { orderId, expectedVersion, contentHtml, templateCode, unverifiedOcrRowIds }
  ) => {
    const doctor = await requireDoctorForSignOff(ctx);
    const order = await ctx.db.get("orders", orderId);
    if (order === null) {
      throw new ConvexError("ORDER_NOT_FOUND");
    }
    if (order.version !== expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    // Allow direct doctor sign-off from `pending_sample`, `sample_collected`, or `draft_entered`.
    if (
      order.status !== "pending_sample" &&
      order.status !== "sample_collected" &&
      order.status !== "draft_entered"
    ) {
      throw new ConvexError("INVALID_ORDER_TRANSITION");
    }

    const latest = await ctx.db
      .query("reportVersions")
      .withIndex("by_order_version", (q) => q.eq("orderId", orderId))
      .order("desc")
      .first();

    const rawHtml =
      contentHtml !== undefined ? contentHtml : latest?.contentHtml ?? "";
    const sanitized = sanitizeReportHtml(rawHtml);
    if (!hasMeaningfulHtmlContent(sanitized)) {
      throw new ConvexError("Report content cannot be empty before sign-off.");
    }
    if (!hasFilledStructuredResult(sanitized)) {
      throw new ConvexError("Enter at least one result value before sign-off.");
    }
    const rawPending =
      unverifiedOcrRowIds !== undefined
        ? unverifiedOcrRowIds
        : latest?.status === "draft"
          ? latest.unverifiedOcrRowIds ?? []
          : [];
    const pendingVerify = Array.from(
      new Set(rawPending.map((id) => id.trim()).filter(Boolean))
    );
    if (pendingVerify.length > 0) {
      throw new ConvexError(
        `Verify ${pendingVerify.length} scanned value${pendingVerify.length === 1 ? "" : "s"} before sign-off.`
      );
    }

    const now = Date.now();
    let reportVersionId;
    let versionNumber;

    if (latest !== null && latest.status === "draft") {
      await ctx.db.patch("reportVersions", latest._id, {
        contentHtml: sanitized,
        templateCode: templateCode?.trim().toUpperCase() || latest.templateCode,
        unverifiedOcrRowIds: undefined,
        status: "signed_off",
        signedOffBy: doctor._id,
        signedOffByName: doctor.name,
        signedOffQualification: doctor.qualification,
        signedOffRegistrationNo: doctor.registrationNo,
        signedOffAt: now,
      });
      reportVersionId = latest._id;
      versionNumber = latest.versionNumber;
    } else {
      versionNumber = latest ? latest.versionNumber + 1 : 1;
      reportVersionId = await ctx.db.insert("reportVersions", {
        orderId,
        versionNumber,
        previousVersionId: latest?._id,
        status: "signed_off",
        isAmendment: false,
        templateCode: templateCode?.trim().toUpperCase() || undefined,
        contentHtml: sanitized,
        enteredBy: doctor._id,
        enteredByName: doctor.name,
        enteredAt: now,
        signedOffBy: doctor._id,
        signedOffByName: doctor.name,
        signedOffQualification: doctor.qualification,
        signedOffRegistrationNo: doctor.registrationNo,
        signedOffAt: now,
      });
    }

    const nextOrderVersion = order.version + 1;
    await ctx.db.patch("orders", orderId, {
      status: "signed_off",
      signedOffAt: now,
      signedOffBy: doctor._id,
      signedOffByName: doctor.name,
      version: nextOrderVersion,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: doctor._id,
      actorName: doctor.name,
      action: "report.signed_off",
      targetTable: "reportVersions",
      targetId: reportVersionId,
      summary: `Signed off report v${versionNumber} for ${order.serviceCode} (${order.labNo})`,
      metadata: {
        uhid: order.patientSnapshot.uhid,
        billNo: order.billNo,
        labNo: order.labNo,
        serviceCode: order.serviceCode,
        via: "result_entry",
      },
    });

    return { reportVersionId, versionNumber, orderVersion: nextOrderVersion, signedOffAt: now };
  },
});

/**
 * Doctor-only immutable amendment (Rule 8).
 * NEVER mutates previous `reportVersions` rows; inserts `v(N+1)` with required `amendmentReason`.
 */
export const amendSignedReport = mutation({
  args: {
    orderId: v.id("orders"),
    expectedVersion: v.number(),
    amendmentReason: v.string(),
    contentHtml: v.string(),
    templateCode: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { orderId, expectedVersion, amendmentReason, contentHtml, templateCode }
  ) => {
    const doctor = await requireDoctorForSignOff(ctx);
    const trimmedReason = amendmentReason.trim();
    if (trimmedReason.length < 5) {
      throw new ConvexError("Amendment reason must be at least 5 characters.");
    }

    const order = await ctx.db.get("orders", orderId);
    if (order === null) {
      throw new ConvexError("ORDER_NOT_FOUND");
    }
    if (order.version !== expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (order.status !== "signed_off") {
      throw new ConvexError("INVALID_ORDER_TRANSITION");
    }

    const latest = await ctx.db
      .query("reportVersions")
      .withIndex("by_order_version", (q) => q.eq("orderId", orderId))
      .order("desc")
      .first();
    if (latest === null) {
      throw new ConvexError("REPORT_NOT_FOUND");
    }

    const sanitized = sanitizeReportHtml(contentHtml);
    if (!hasMeaningfulHtmlContent(sanitized)) {
      throw new ConvexError("Amended report content cannot be empty.");
    }
    if (!hasFilledStructuredResult(sanitized)) {
      throw new ConvexError("Enter at least one result value before signing.");
    }

    const now = Date.now();
    const versionNumber = latest.versionNumber + 1;

    // Insert immutable new version — NEVER patch `latest`.
    const reportVersionId = await ctx.db.insert("reportVersions", {
      orderId,
      versionNumber,
      previousVersionId: latest._id,
      status: "signed_off",
      isAmendment: true,
      amendmentReason: trimmedReason,
      templateCode: templateCode?.trim().toUpperCase() || latest.templateCode,
      contentHtml: sanitized,
      enteredBy: doctor._id,
      enteredByName: doctor.name,
      enteredAt: now,
      signedOffBy: doctor._id,
      signedOffByName: doctor.name,
      signedOffQualification: doctor.qualification,
      signedOffRegistrationNo: doctor.registrationNo,
      signedOffAt: now,
    });

    const nextOrderVersion = order.version + 1;
    await ctx.db.patch("orders", orderId, {
      signedOffAt: now,
      signedOffBy: doctor._id,
      signedOffByName: doctor.name,
      version: nextOrderVersion,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: doctor._id,
      actorName: doctor.name,
      action: "report.amended",
      targetTable: "reportVersions",
      targetId: reportVersionId,
      summary: `Amended report to v${versionNumber} for ${order.serviceCode} (${order.labNo}): ${trimmedReason}`,
      metadata: {
        uhid: order.patientSnapshot.uhid,
        billNo: order.billNo,
        labNo: order.labNo,
        serviceCode: order.serviceCode,
        reason: trimmedReason,
        via: "result_entry",
      },
    });

    return {
      reportVersionId,
      versionNumber,
      previousVersionId: latest._id,
      orderVersion: nextOrderVersion,
      signedOffAt: now,
    };
  },
});
