import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { assertNonNegativePaise } from "./lib/money";
import { serviceDepartmentValidator } from "./schema";

const ALL_STAFF_ROLES = ["reception", "lab", "doctor", "admin"] as const;

function normalizeCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,24}$/.test(code)) {
    throw new ConvexError(
      "Service code must be 2–24 characters (letters, numbers, hyphens)."
    );
  }
  return code;
}

export const listActive = query({
  args: {
    department: v.optional(serviceDepartmentValidator),
  },
  handler: async (ctx, { department }) => {
    await requireRole(ctx, ALL_STAFF_ROLES);
    if (department !== undefined) {
      return await ctx.db
        .query("services")
        .withIndex("by_active_dept", (q) =>
          q.eq("isActive", true).eq("department", department)
        )
        .take(200);
    }
    return await ctx.db
      .query("services")
      .withIndex("by_active_sort", (q) => q.eq("isActive", true))
      .take(200);
  },
});

export const listAll = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, ["admin"]);
    return await ctx.db
      .query("services")
      .order("desc")
      .paginate(paginationOpts);
  },
});

export const upsertService = mutation({
  args: {
    serviceId: v.optional(v.id("services")),
    expectedVersion: v.optional(v.number()),
    code: v.string(),
    alias: v.optional(v.string()),
    name: v.string(),
    department: serviceDepartmentValidator,
    pricePaise: v.number(),
    sampleType: v.optional(v.string()),
    requiresReport: v.boolean(),
    sortOrder: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ["admin"]);
    const code = normalizeCode(args.code);
    const name = args.name.trim();
    if (name.length < 2) {
      throw new ConvexError("Service name must be at least 2 characters.");
    }
    const pricePaise = assertNonNegativePaise(args.pricePaise, "pricePaise");
    const alias = args.alias?.trim().toLowerCase() || undefined;
    const sampleType = args.sampleType?.trim() || undefined;
    const now = Date.now();

    const byCode = await ctx.db
      .query("services")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();

    if (args.serviceId === undefined) {
      if (byCode !== null) {
        throw new ConvexError("SERVICE_CODE_TAKEN");
      }
      const serviceId = await ctx.db.insert("services", {
        code,
        alias,
        name,
        department: args.department,
        pricePaise,
        sampleType,
        requiresReport: args.requiresReport,
        isActive: args.isActive ?? true,
        sortOrder: args.sortOrder ?? 100,
        version: 1,
        updatedAt: now,
      });

      await recordAuditLog(ctx, {
        actorUserId: actor._id,
        actorName: actor.name,
        action: "service.created",
        targetTable: "services",
        targetId: serviceId,
        summary: `Created service ${code} (${name})`,
        metadata: {
          serviceCode: code,
          amountPaise: pricePaise,
          via: "admin_ui",
        },
      });

      return { serviceId, version: 1 };
    }

    const existing = await ctx.db.get("services", args.serviceId);
    if (existing === null) {
      throw new ConvexError("SERVICE_NOT_FOUND");
    }
    if (
      args.expectedVersion !== undefined &&
      existing.version !== args.expectedVersion
    ) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (byCode !== null && byCode._id !== existing._id) {
      throw new ConvexError("SERVICE_CODE_TAKEN");
    }

    const nextVersion = existing.version + 1;
    await ctx.db.patch("services", existing._id, {
      code,
      alias,
      name,
      department: args.department,
      pricePaise,
      sampleType,
      requiresReport: args.requiresReport,
      isActive: args.isActive ?? existing.isActive,
      sortOrder: args.sortOrder ?? existing.sortOrder,
      version: nextVersion,
      updatedAt: now,
    });

    // Keep linked report templates attached when a service code is renamed.
    if (existing.code !== code) {
      const linkedTemplates = await ctx.db
        .query("reportTemplates")
        .withIndex("by_serviceCode", (q) => q.eq("serviceCode", existing.code))
        .take(50);
      for (const tpl of linkedTemplates) {
        await ctx.db.patch("reportTemplates", tpl._id, {
          serviceCode: code,
          version: tpl.version + 1,
          updatedAt: now,
        });
      }
    }

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "service.updated",
      targetTable: "services",
      targetId: existing._id,
      summary: `Updated service ${code} (${name})`,
      metadata: {
        serviceCode: code,
        amountPaise: pricePaise,
        via: "admin_ui",
      },
    });

    return { serviceId: existing._id, version: nextVersion };
  },
});

export const setServiceActive = mutation({
  args: {
    serviceId: v.id("services"),
    isActive: v.boolean(),
  },
  handler: async (ctx, { serviceId, isActive }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const existing = await ctx.db.get("services", serviceId);
    if (existing === null) {
      throw new ConvexError("SERVICE_NOT_FOUND");
    }
    if (existing.isActive === isActive) {
      return { version: existing.version };
    }

    const nextVersion = existing.version + 1;
    await ctx.db.patch("services", serviceId, {
      isActive,
      version: nextVersion,
      updatedAt: Date.now(),
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: isActive ? "service.activated" : "service.deactivated",
      targetTable: "services",
      targetId: serviceId,
      summary: `${isActive ? "Activated" : "Deactivated"} service ${existing.code}`,
      metadata: {
        serviceCode: existing.code,
        isActive,
        via: "admin_ui",
      },
    });

    return { version: nextVersion };
  },
});
