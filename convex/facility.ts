import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";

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
