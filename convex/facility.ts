import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { workflowModeValidator, type WorkflowMode } from "./schema";

const ALL_STAFF_ROLES = ["admin", "reception", "lab", "doctor"] as const;

export const DEFAULT_FACILITY_SETTINGS = {
  key: "default" as const,
  hospitalName: "Demo Diagnostic Centre",
  tagline: "Outpatient & Clinical Diagnostic Services",
  addressLines: ["123 Sample Main Road"],
  cityStatePin: "Demo City, Assam 781000",
  phone: "+91 00000 00000",
  email: "desk@example-clinic.test",
  website: undefined as string | undefined,
  registrationNo: "DEMO-EST-2026-001",
  gstin: undefined as string | undefined,
  accreditationLine: undefined as string | undefined,
  reportFooterNote:
    "Please correlate clinically. Partial reproduction of this report is not permitted. Valid only for the specimen received.",
  receiptFooterNote:
    "Please preserve this receipt for report collection. Subject to local clinic terms.",
  showDiscountApproverOnPatientCopy: false,
  defaultReceiptPaper: "a5" as "a5" | "thermal80" | "a4",
  defaultLetterheadMode: "digital" as "digital" | "preprinted",
  preprintedTopMarginMm: 38,
  pcpndtDeclaration: undefined as string | undefined,
  workflowMode: "full_hospital" as WorkflowMode,
  upiVpa: undefined as string | undefined,
  upiPayeeName: undefined as string | undefined,
  upiMerchantMode: false,
  upiMc: undefined as string | undefined,
};

/**
 * Returns the clinic branding & print defaults (accessible to all active staff roles).
 * Falls back to clearly fake demo defaults until an admin configures real details.
 */
export const get = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ALL_STAFF_ROLES);
    const doc = await ctx.db
      .query("facilitySettings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    if (doc === null) {
      return {
        ...DEFAULT_FACILITY_SETTINGS,
        logoStorageId: undefined,
        logoUrl: null as string | null,
        isConfigured: false,
        updatedAt: null as number | null,
      };
    }

    const logoUrl = doc.logoStorageId
      ? await ctx.storage.getUrl(doc.logoStorageId)
      : null;

    return {
      ...doc,
      workflowMode: doc.workflowMode ?? ("full_hospital" as WorkflowMode),
      logoUrl,
      isConfigured: true,
    };
  },
});

export const generateLogoUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["admin"]);
    return await ctx.storage.generateUploadUrl();
  },
});

const ALLOWED_LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/;
const UPI_MC_RE = /^\d{4}$/;

export const update = mutation({
  args: {
    hospitalName: v.string(),
    tagline: v.optional(v.string()),
    addressLines: v.array(v.string()),
    cityStatePin: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    website: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
    gstin: v.optional(v.string()),
    accreditationLine: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    removeLogo: v.optional(v.boolean()),
    reportFooterNote: v.string(),
    receiptFooterNote: v.string(),
    showDiscountApproverOnPatientCopy: v.boolean(),
    defaultReceiptPaper: v.union(
      v.literal("a5"),
      v.literal("thermal80"),
      v.literal("a4")
    ),
    defaultLetterheadMode: v.union(
      v.literal("digital"),
      v.literal("preprinted")
    ),
    preprintedTopMarginMm: v.number(),
    pcpndtDeclaration: v.optional(v.string()),
    workflowMode: v.optional(workflowModeValidator),
    upiVpa: v.optional(v.string()),
    upiPayeeName: v.optional(v.string()),
    upiMerchantMode: v.optional(v.boolean()),
    upiMc: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ["admin"]);

    const hospitalName = args.hospitalName.trim();
    if (hospitalName.length < 2) {
      throw new ConvexError("Hospital name must be at least 2 characters.");
    }
    const cityStatePin = args.cityStatePin.trim();
    if (!cityStatePin) {
      throw new ConvexError("City, state, and PIN are required.");
    }
    const phone = args.phone.trim();
    if (!phone) {
      throw new ConvexError("Phone number is required.");
    }
    if (
      !Number.isFinite(args.preprintedTopMarginMm) ||
      args.preprintedTopMarginMm < 0 ||
      args.preprintedTopMarginMm > 100
    ) {
      throw new ConvexError("Pre-printed top margin must be between 0 and 100 mm.");
    }

    const addressLines = args.addressLines
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 4);

    const existing = await ctx.db
      .query("facilitySettings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    let nextLogoId = existing?.logoStorageId;
    if (args.removeLogo) {
      nextLogoId = undefined;
    } else if (args.logoStorageId !== undefined) {
      if (args.logoStorageId !== existing?.logoStorageId) {
        const [storageMeta, usedAsAttachment] = await Promise.all([
          ctx.db.system.get("_storage", args.logoStorageId),
          ctx.db
            .query("caseAttachments")
            .withIndex("by_storageId", (q) =>
              q.eq("storageId", args.logoStorageId!)
            )
            .first(),
        ]);
        if (storageMeta === null) {
          throw new ConvexError("Uploaded logo file not found. Please retry.");
        }
        if (usedAsAttachment !== null) {
          throw new ConvexError("FILE_ALREADY_ATTACHED");
        }
        if (
          !storageMeta.contentType ||
          !ALLOWED_LOGO_TYPES.has(storageMeta.contentType)
        ) {
          throw new ConvexError("Upload a PNG, JPG, or WebP logo image.");
        }
        if (
          !Number.isFinite(storageMeta.size) ||
          storageMeta.size <= 0 ||
          storageMeta.size > MAX_LOGO_BYTES
        ) {
          throw new ConvexError("Logo file must be 2 MB or smaller.");
        }
      }
      nextLogoId = args.logoStorageId;
    }

    if (
      existing?.logoStorageId &&
      existing.logoStorageId !== nextLogoId
    ) {
      try {
        await ctx.storage.delete(existing.logoStorageId);
      } catch {
        // Ignore already-deleted blob references.
      }
    }

    const now = Date.now();
    const payload = {
      key: "default" as const,
      hospitalName,
      tagline: args.tagline?.trim() || undefined,
      addressLines,
      cityStatePin,
      phone,
      email: args.email?.trim() || undefined,
      website: args.website?.trim() || undefined,
      registrationNo: args.registrationNo?.trim() || undefined,
      gstin: args.gstin?.trim() || undefined,
      accreditationLine: args.accreditationLine?.trim() || undefined,
      logoStorageId: nextLogoId,
      reportFooterNote: args.reportFooterNote.trim(),
      receiptFooterNote: args.receiptFooterNote.trim(),
      showDiscountApproverOnPatientCopy: args.showDiscountApproverOnPatientCopy,
      defaultReceiptPaper: args.defaultReceiptPaper,
      defaultLetterheadMode: args.defaultLetterheadMode,
      preprintedTopMarginMm: Math.round(args.preprintedTopMarginMm),
      pcpndtDeclaration: args.pcpndtDeclaration?.trim() || undefined,
      workflowMode:
        args.workflowMode ??
        existing?.workflowMode ??
        ("full_hospital" as WorkflowMode),
      upiVpa: existing?.upiVpa,
      upiPayeeName: existing?.upiPayeeName,
      upiMerchantMode: existing?.upiMerchantMode,
      upiMc: existing?.upiMc,
      updatedBy: actor._id,
      updatedAt: now,
    };

    let targetId: string;
    if (existing === null) {
      targetId = await ctx.db.insert("facilitySettings", payload);
    } else {
      await ctx.db.patch("facilitySettings", existing._id, payload);
      targetId = existing._id;
    }

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "facility.updated",
      targetTable: "facilitySettings",
      targetId,
      summary: `Updated hospital branding & print settings (${hospitalName})`,
      metadata: {
        via: "admin_branding",
      },
    });

    return { saved: true, updatedAt: now };
  },
});

/**
 * Updates non-secret direct UPI QR display settings (admin only).
 * Gateway API keys and webhook secrets MUST live in Convex env vars, never here.
 */
export const updatePayments = mutation({
  args: {
    upiVpa: v.optional(v.string()),
    upiPayeeName: v.optional(v.string()),
    upiMerchantMode: v.boolean(),
    upiMc: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ["admin"]);

    const upiVpa = args.upiVpa?.trim() || undefined;
    if (upiVpa && !UPI_VPA_RE.test(upiVpa)) {
      throw new ConvexError("Enter a valid UPI ID (e.g. clinicname@upi).");
    }

    const upiPayeeName = args.upiPayeeName?.trim().slice(0, 50) || undefined;
    const upiMc = args.upiMerchantMode ? args.upiMc?.trim() || undefined : undefined;
    if (upiMc && !UPI_MC_RE.test(upiMc)) {
      throw new ConvexError("Merchant category code (MCC) must be 4 digits.");
    }

    const existing = await ctx.db
      .query("facilitySettings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    const now = Date.now();
    let targetId: string;
    if (existing === null) {
      targetId = await ctx.db.insert("facilitySettings", {
        ...DEFAULT_FACILITY_SETTINGS,
        upiVpa,
        upiPayeeName,
        upiMerchantMode: args.upiMerchantMode,
        upiMc,
        updatedBy: actor._id,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch("facilitySettings", existing._id, {
        upiVpa,
        upiPayeeName,
        upiMerchantMode: args.upiMerchantMode,
        upiMc,
        updatedBy: actor._id,
        updatedAt: now,
      });
      targetId = existing._id;
    }

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "facility.payments_updated",
      targetTable: "facilitySettings",
      targetId,
      summary: upiVpa
        ? `Updated direct UPI QR settings (${upiVpa})`
        : "Cleared direct UPI QR ID",
      metadata: {
        via: "admin_payments",
      },
    });

    return { saved: true, updatedAt: now };
  },
});
