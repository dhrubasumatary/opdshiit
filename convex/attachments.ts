import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";

const ATTACHMENT_READ_ROLES = ["lab", "doctor", "admin"] as const;
const ATTACHMENT_WRITE_ROLES = ["lab", "doctor"] as const;

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ATTACHMENT_WRITE_ROLES);
    return await ctx.storage.generateUploadUrl();
  },
});

export const attachToLabNo = mutation({
  args: {
    labNo: v.string(),
    patientId: v.id("patients"),
    storageId: v.id("_storage"),
    fileName: v.string(),
    mimeType: v.string(),
    sizeBytes: v.number(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ATTACHMENT_WRITE_ROLES);
    const trimmedLabNo = args.labNo.trim().toUpperCase();
    if (!trimmedLabNo) {
      throw new ConvexError("Missing labNo.");
    }

    const storageMeta = await ctx.db.system.get("_storage", args.storageId);
    if (storageMeta === null) {
      throw new ConvexError("Uploaded file not found. Please retry upload.");
    }

    const realMime = storageMeta.contentType ?? args.mimeType;
    if (!ALLOWED_MIME_TYPES.has(realMime)) {
      throw new ConvexError("Upload a PDF, PNG, JPG, or WebP analyzer report.");
    }
    if (!Number.isFinite(storageMeta.size) || storageMeta.size <= 0) {
      throw new ConvexError("File appears empty.");
    }
    if (storageMeta.size > MAX_ATTACHMENT_BYTES) {
      throw new ConvexError("File must be 10 MB or smaller.");
    }

    const [orders, existingAtt, facility] = await Promise.all([
      ctx.db
        .query("orders")
        .withIndex("by_labNo", (q) => q.eq("labNo", trimmedLabNo))
        .take(50),
      ctx.db
        .query("caseAttachments")
        .withIndex("by_storageId", (q) => q.eq("storageId", args.storageId))
        .first(),
      ctx.db
        .query("facilitySettings")
        .withIndex("by_key", (q) => q.eq("key", "default"))
        .unique(),
    ]);

    if (orders.length === 0) {
      throw new ConvexError("LAB_NO_NOT_FOUND");
    }
    if (orders[0].patientId !== args.patientId) {
      throw new ConvexError("PATIENT_LAB_MISMATCH");
    }
    if (existingAtt !== null || facility?.logoStorageId === args.storageId) {
      throw new ConvexError("FILE_ALREADY_ATTACHED");
    }

    const cleanName = args.fileName.trim().slice(0, 120) || "analyzer-file";
    const attachmentId = await ctx.db.insert("caseAttachments", {
      labNo: trimmedLabNo,
      patientId: orders[0].patientId,
      storageId: args.storageId,
      fileName: cleanName,
      mimeType: realMime,
      sizeBytes: Math.round(storageMeta.size),
      uploadedBy: actor._id,
      uploadedByName: actor.name,
      createdAt: Date.now(),
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "attachment.uploaded",
      targetTable: "caseAttachments",
      targetId: attachmentId,
      summary: `Attached ${cleanName} to ${trimmedLabNo}`,
      metadata: {
        labNo: trimmedLabNo,
        uhid: orders[0].patientSnapshot.uhid,
        via: "result_entry",
      },
    });

    return { attachmentId };
  },
});

export const listByLabNo = query({
  args: {
    labNo: v.string(),
  },
  handler: async (ctx, { labNo }) => {
    await requireRole(ctx, ATTACHMENT_READ_ROLES);
    const trimmedLabNo = labNo.trim().toUpperCase();
    if (!trimmedLabNo) return [];
    const docs = await ctx.db
      .query("caseAttachments")
      .withIndex("by_labNo", (q) => q.eq("labNo", trimmedLabNo))
      .order("desc")
      .take(20);

    return await Promise.all(
      docs.map(async (doc) => ({
        ...doc,
        url: await ctx.storage.getUrl(doc.storageId),
      }))
    );
  },
});

export const removeAttachment = mutation({
  args: {
    attachmentId: v.id("caseAttachments"),
  },
  handler: async (ctx, { attachmentId }) => {
    const actor = await requireRole(ctx, ATTACHMENT_WRITE_ROLES);
    const doc = await ctx.db.get("caseAttachments", attachmentId);
    if (doc === null) {
      throw new ConvexError("ATTACHMENT_NOT_FOUND");
    }

    const labOrders = await ctx.db
      .query("orders")
      .withIndex("by_labNo", (q) => q.eq("labNo", doc.labNo))
      .take(50);
    if (labOrders.some((o) => o.status === "signed_off")) {
      throw new ConvexError(
        "Cannot remove source files from a case with signed reports."
      );
    }

    try {
      await ctx.storage.delete(doc.storageId);
    } catch {
      // Ignore already-deleted blob references so DB row cannot be stranded.
    }
    await ctx.db.delete("caseAttachments", attachmentId);

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "attachment.removed",
      targetTable: "caseAttachments",
      targetId: attachmentId,
      summary: `Removed ${doc.fileName} from ${doc.labNo}`,
      metadata: {
        labNo: doc.labNo,
        via: "result_entry",
      },
    });

    return { removed: true };
  },
});
