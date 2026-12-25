import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { hasMeaningfulHtmlContent, sanitizeReportHtml } from "./lib/html";
import { serviceDepartmentValidator } from "./schema";

const CLINICAL_ROLES = ["lab", "doctor", "admin"] as const;

function normalizeCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,32}$/.test(code)) {
    throw new ConvexError(
      "Template code must be 2–32 characters (letters, numbers, hyphens)."
    );
  }
  return code;
}

export const listActive = query({
  args: {
    department: v.optional(serviceDepartmentValidator),
    serviceCode: v.optional(v.string()),
  },
  handler: async (ctx, { department, serviceCode }) => {
    await requireRole(ctx, CLINICAL_ROLES);

    if (serviceCode !== undefined) {
      const normalized = serviceCode.trim().toUpperCase();
      return await ctx.db
        .query("reportTemplates")
        .withIndex("by_serviceCode", (q) =>
          q.eq("serviceCode", normalized).eq("isActive", true)
        )
        .take(50);
    }

    if (department !== undefined) {
      return await ctx.db
        .query("reportTemplates")
        .withIndex("by_active_dept", (q) =>
          q.eq("isActive", true).eq("department", department)
        )
        .take(100);
    }

    return await ctx.db
      .query("reportTemplates")
      .withIndex("by_active_dept", (q) => q.eq("isActive", true))
      .take(100);
  },
});

export const listAll = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, ["admin"]);
    return await ctx.db
      .query("reportTemplates")
      .order("desc")
      .paginate(paginationOpts);
  },
});

export const upsertTemplate = mutation({
  args: {
    templateId: v.optional(v.id("reportTemplates")),
    expectedVersion: v.optional(v.number()),
    code: v.string(),
    name: v.string(),
    department: serviceDepartmentValidator,
    serviceCode: v.optional(v.string()),
    contentHtml: v.string(),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ["admin"]);
    const code = normalizeCode(args.code);
    const name = args.name.trim();
    if (name.length < 2) {
      throw new ConvexError("Template name must be at least 2 characters.");
    }
    const sanitized = sanitizeReportHtml(args.contentHtml);
    if (!hasMeaningfulHtmlContent(sanitized)) {
      throw new ConvexError("Template content cannot be empty.");
    }
    const serviceCode = args.serviceCode?.trim().toUpperCase() || undefined;
    const now = Date.now();

    const byCode = await ctx.db
      .query("reportTemplates")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();

    const existing = args.templateId
      ? await ctx.db.get("reportTemplates", args.templateId)
      : null;
    if (args.templateId !== undefined && existing === null) {
      throw new ConvexError("TEMPLATE_NOT_FOUND");
    }
    const targetActive = args.isActive ?? existing?.isActive ?? true;

    if (serviceCode !== undefined && targetActive) {
      const dupActive = await ctx.db
        .query("reportTemplates")
        .withIndex("by_serviceCode", (q) =>
          q.eq("serviceCode", serviceCode).eq("isActive", true)
        )
        .take(5);
      const conflict = dupActive.find((tpl) => tpl._id !== args.templateId);
      if (conflict) {
        throw new ConvexError(
          `An active template (${conflict.code}) is already mapped to ${serviceCode}.`
        );
      }
    }

    if (args.templateId === undefined) {
      if (byCode !== null) {
        throw new ConvexError("TEMPLATE_CODE_TAKEN");
      }
      const templateId = await ctx.db.insert("reportTemplates", {
        code,
        name,
        department: args.department,
        serviceCode,
        contentHtml: sanitized,
        isActive: targetActive,
        version: 1,
        updatedAt: now,
      });

      await recordAuditLog(ctx, {
        actorUserId: actor._id,
        actorName: actor.name,
        action: "template.created",
        targetTable: "reportTemplates",
        targetId: templateId,
        summary: `Created report template ${code} (${name})`,
        metadata: {
          templateCode: code,
          serviceCode,
          via: "admin_ui",
        },
      });

      return { templateId, version: 1 };
    }

    if (existing === null) {
      throw new ConvexError("TEMPLATE_NOT_FOUND");
    }
    if (
      args.expectedVersion !== undefined &&
      existing.version !== args.expectedVersion
    ) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (byCode !== null && byCode._id !== existing._id) {
      throw new ConvexError("TEMPLATE_CODE_TAKEN");
    }

    const nextVersion = existing.version + 1;
    await ctx.db.patch("reportTemplates", existing._id, {
      code,
      name,
      department: args.department,
      serviceCode,
      contentHtml: sanitized,
      isActive: args.isActive ?? existing.isActive,
      version: nextVersion,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "template.updated",
      targetTable: "reportTemplates",
      targetId: existing._id,
      summary: `Updated report template ${code} (${name})`,
      metadata: {
        templateCode: code,
        serviceCode,
        via: "admin_ui",
      },
    });

    return { templateId: existing._id, version: nextVersion };
  },
});

export const setTemplateActive = mutation({
  args: {
    templateId: v.id("reportTemplates"),
    isActive: v.boolean(),
  },
  handler: async (ctx, { templateId, isActive }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const existing = await ctx.db.get("reportTemplates", templateId);
    if (existing === null) {
      throw new ConvexError("TEMPLATE_NOT_FOUND");
    }
    if (existing.isActive === isActive) {
      return { version: existing.version };
    }

    if (isActive && existing.serviceCode !== undefined) {
      const dupActive = await ctx.db
        .query("reportTemplates")
        .withIndex("by_serviceCode", (q) =>
          q.eq("serviceCode", existing.serviceCode).eq("isActive", true)
        )
        .take(5);
      const conflict = dupActive.find((tpl) => tpl._id !== existing._id);
      if (conflict) {
        throw new ConvexError(
          `An active template (${conflict.code}) is already mapped to ${existing.serviceCode}.`
        );
      }
    }

    const nextVersion = existing.version + 1;
    await ctx.db.patch("reportTemplates", templateId, {
      isActive,
      version: nextVersion,
      updatedAt: Date.now(),
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: isActive ? "template.activated" : "template.deactivated",
      targetTable: "reportTemplates",
      targetId: templateId,
      summary: `${isActive ? "Activated" : "Deactivated"} template ${existing.code}`,
      metadata: {
        templateCode: existing.code,
        isActive,
        via: "admin_ui",
      },
    });

    return { version: nextVersion };
  },
});
