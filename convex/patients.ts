import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { formatPatientAgeLabel, normalizeIndianMobile } from "./lib/constants";
import { getIstYear, toIstBusinessDate } from "./lib/dates";
import { formatUhid, nextSequence } from "./lib/sequences";
import { patientGenderValidator } from "./schema";

const FRONT_DESK_ROLES = ["reception", "admin"] as const;
const ALL_CLINICAL_ROLES = ["reception", "lab", "doctor", "admin"] as const;

function validateMobile(raw: string, required: boolean): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (required) {
      throw new ConvexError("Mobile number is required (10 digits).");
    }
    return undefined;
  }
  const normalized = normalizeIndianMobile(trimmed);
  if (!/^\d{10}$/.test(normalized)) {
    throw new ConvexError("Enter a valid 10-digit mobile number.");
  }
  return normalized;
}

function validateAge(
  ageYears: number,
  ageMonths?: number,
  ageDays?: number
): void {
  if (!Number.isInteger(ageYears) || ageYears < 0 || ageYears > 130) {
    throw new ConvexError("Age (years) must be a whole number between 0 and 130.");
  }
  if (
    ageMonths !== undefined &&
    (!Number.isInteger(ageMonths) || ageMonths < 0 || ageMonths > 11)
  ) {
    throw new ConvexError("Age (months) must be between 0 and 11.");
  }
  if (
    ageDays !== undefined &&
    (!Number.isInteger(ageDays) || ageDays < 0 || ageDays > 90)
  ) {
    throw new ConvexError("Age (days) must be between 0 and 90.");
  }
  if (
    ageYears === 0 &&
    (ageMonths ?? 0) === 0 &&
    ageDays === undefined
  ) {
    throw new ConvexError("Enter a valid age (years, months, or days).");
  }
}

function buildSearchText(uhid: string, fullName: string, mobile: string): string {
  return `${uhid} ${fullName} ${mobile}`.toLowerCase().trim();
}

/**
 * Search active patients by exact 10-digit mobile (returning all family members),
 * exact UHID (`OPD-YYYY-NNNNN`), or name/UHID/mobile text search.
 * Bounded to at most 20 results (Rule 6: no unbounded `.collect()`).
 */
export const search = query({
  args: {
    term: v.string(),
  },
  handler: async (ctx, { term }) => {
    await requireRole(ctx, ALL_CLINICAL_ROLES);
    const trimmed = term.trim();
    if (trimmed.length < 2) {
      return [];
    }

    const digits = normalizeIndianMobile(trimmed);
    if (/^\d{10}$/.test(digits)) {
      return await ctx.db
        .query("patients")
        .withIndex("by_mobile", (q) => q.eq("mobile", digits).eq("isActive", true))
        .take(20);
    }

    if (/^opd-\d{4}-\d{5}$/i.test(trimmed)) {
      const exact = await ctx.db
        .query("patients")
        .withIndex("by_uhid", (q) => q.eq("uhid", trimmed.toUpperCase()))
        .unique();
      return exact && exact.isActive ? [exact] : [];
    }

    return await ctx.db
      .query("patients")
      .withSearchIndex("search_patients", (q) =>
        q.search("searchText", trimmed.toLowerCase()).eq("isActive", true)
      )
      .take(20);
  },
});

/**
 * Returns active family members sharing a 10-digit mobile number (Rule 4).
 */
export const findByMobile = query({
  args: {
    mobile: v.string(),
  },
  handler: async (ctx, { mobile }) => {
    await requireRole(ctx, ALL_CLINICAL_ROLES);
    const digits = normalizeIndianMobile(mobile);
    if (!/^\d{10}$/.test(digits)) {
      return [];
    }
    return await ctx.db
      .query("patients")
      .withIndex("by_mobile", (q) => q.eq("mobile", digits).eq("isActive", true))
      .take(20);
  },
});

export const getById = query({
  args: {
    patientId: v.id("patients"),
  },
  handler: async (ctx, { patientId }) => {
    await requireRole(ctx, ALL_CLINICAL_ROLES);
    return await ctx.db.get("patients", patientId);
  },
});

export const listRecent = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    return await ctx.db
      .query("patients")
      .order("desc")
      .paginate(paginationOpts);
  },
});

const IST_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Deduplicated front-desk directory of patients who registered OR were billed
 * on a given IST business date (`YYYY-MM-DD`). Uses indexed bounded reads only.
 */
export const listActivityByDate = query({
  args: {
    businessDate: v.string(),
  },
  handler: async (ctx, { businessDate }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    if (!IST_DATE_RE.test(businessDate)) {
      throw new ConvexError("Invalid date format (expected YYYY-MM-DD).");
    }

    const [dayBills, dayPatients] = await Promise.all([
      ctx.db
        .query("bills")
        .withIndex("by_businessDate_createdAt", (q) =>
          q.eq("businessDate", businessDate)
        )
        .order("desc")
        .take(150),
      ctx.db
        .query("patients")
        .withIndex("by_registeredDate", (q) =>
          q.eq("registeredDate", businessDate)
        )
        .order("desc")
        .take(150),
    ]);

    type Entry = {
      patientId: typeof dayPatients[number]["_id"];
      uhid: string;
      fullName: string;
      mobile: string;
      ageLabel: string;
      gender: "male" | "female" | "other";
      lastActivityAt: number;
      registeredThatDay: boolean;
      billCount: number;
      totalBilledPaise: number;
      dayDuePaise: number;
      patientDuesPaise: number;
      latestBillNo?: string;
      latestLabNo?: string;
      itemsSummary: string;
    };

    const byPatient = new Map<string, Entry>();
    const patientCache = new Map<string, typeof dayPatients[number] | null>();

    for (const pt of dayPatients) {
      patientCache.set(pt._id, pt);
    }

    let billCount = 0;
    let totalBilledPaise = 0;
    let dueCount = 0;

    for (const bill of dayBills) {
      const isCancelled = bill.status === "cancelled";
      if (!isCancelled) {
        billCount += 1;
        totalBilledPaise += bill.netPaise;
        if (bill.status === "partial" && bill.duePaise > 0) {
          dueCount += 1;
        }
      }

      const key = bill.patientId;
      let existing = byPatient.get(key);
      if (!existing) {
        let pt = patientCache.get(key);
        if (pt === undefined) {
          pt = await ctx.db.get("patients", bill.patientId);
          patientCache.set(key, pt);
        }
        const firstItems = bill.items.slice(0, 2).map((i) => i.name);
        const extra = bill.items.length > 2 ? ` +${bill.items.length - 2}` : "";
        existing = {
          patientId: bill.patientId,
          uhid: pt?.uhid ?? bill.patientSnapshot.uhid,
          fullName: pt
            ? pt.title
              ? `${pt.title} ${pt.fullName}`.trim()
              : pt.fullName
            : bill.patientSnapshot.fullName,
          mobile: pt?.mobile ?? bill.patientSnapshot.mobile,
          ageLabel: pt ? formatPatientAgeLabel(pt) : bill.patientSnapshot.ageLabel,
          gender: pt?.gender ?? bill.patientSnapshot.gender,
          lastActivityAt: bill.createdAt,
          registeredThatDay: false,
          billCount: 0,
          totalBilledPaise: 0,
          dayDuePaise: 0,
          patientDuesPaise: pt?.duesPaise ?? 0,
          latestBillNo: bill.billNo,
          latestLabNo: bill.labNo,
          itemsSummary: isCancelled
            ? "Bill cancelled"
            : `${firstItems.join(", ")}${extra}`,
        };
        byPatient.set(key, existing);
      }

      if (!isCancelled) {
        existing.billCount += 1;
        existing.totalBilledPaise += bill.netPaise;
        if (bill.status === "partial" && bill.duePaise > 0) {
          existing.dayDuePaise += bill.duePaise;
        }
        if (existing.itemsSummary === "Bill cancelled") {
          const firstItems = bill.items.slice(0, 2).map((i) => i.name);
          const extra = bill.items.length > 2 ? ` +${bill.items.length - 2}` : "";
          existing.itemsSummary = `${firstItems.join(", ")}${extra}`;
          existing.latestBillNo = bill.billNo;
          existing.latestLabNo = bill.labNo;
        }
      }
      if (bill.createdAt > existing.lastActivityAt) {
        existing.lastActivityAt = bill.createdAt;
      }
    }

    for (const pt of dayPatients) {
      if (!pt.isActive) continue;
      const existing = byPatient.get(pt._id);
      if (existing) {
        existing.registeredThatDay = true;
        if (pt.createdAt > existing.lastActivityAt) {
          existing.lastActivityAt = pt.createdAt;
        }
      } else {
        byPatient.set(pt._id, {
          patientId: pt._id,
          uhid: pt.uhid,
          fullName: pt.title ? `${pt.title} ${pt.fullName}`.trim() : pt.fullName,
          mobile: pt.mobile,
          ageLabel: formatPatientAgeLabel(pt),
          gender: pt.gender,
          lastActivityAt: pt.createdAt,
          registeredThatDay: true,
          billCount: 0,
          totalBilledPaise: 0,
          dayDuePaise: 0,
          patientDuesPaise: pt.duesPaise,
          itemsSummary: "Registered · No bill yet",
        });
      }
    }

    const visits = Array.from(byPatient.values()).sort(
      (a, b) => b.lastActivityAt - a.lastActivityAt
    );

    return {
      businessDate,
      patientCount: visits.length,
      billCount,
      dueCount,
      totalBilledPaise,
      visits,
      capped: dayBills.length === 150 || dayPatients.length === 150,
    };
  },
});

/**
 * Deduplicated patient counts across up to 7 IST date chips (Today, Yesterday, etc.).
 */
export const getRecentDateCounts = query({
  args: {
    dates: v.array(v.string()),
  },
  handler: async (ctx, { dates }) => {
    await requireRole(ctx, FRONT_DESK_ROLES);
    const boundedDates = dates.filter((d) => IST_DATE_RE.test(d)).slice(0, 7);
    const counts: Record<string, number> = {};

    await Promise.all(
      boundedDates.map(async (date) => {
        const [dayBills, dayPatients] = await Promise.all([
          ctx.db
            .query("bills")
            .withIndex("by_businessDate_createdAt", (q) =>
              q.eq("businessDate", date)
            )
            .take(150),
          ctx.db
            .query("patients")
            .withIndex("by_registeredDate", (q) =>
              q.eq("registeredDate", date)
            )
            .take(150),
        ]);
        const ids = new Set<string>();
        for (const b of dayBills) ids.add(b.patientId);
        for (const p of dayPatients) {
          if (p.isActive) ids.add(p._id);
        }
        counts[date] = ids.size;
      })
    );

    return counts;
  },
});

/**
 * Registers a patient with atomic server-side UHID generation and optional
 * client idempotency key. Multiple family members can share one mobile (Rule 4).
 */
export const create = mutation({
  args: {
    title: v.optional(v.string()),
    fullName: v.string(),
    mobile: v.string(),
    secondMobile: v.optional(v.string()),
    dob: v.optional(v.string()),
    ageYears: v.number(),
    ageMonths: v.optional(v.number()),
    ageDays: v.optional(v.number()),
    gender: patientGenderValidator,
    category: v.optional(v.string()),
    doctor: v.optional(v.string()),
    referredBy: v.optional(v.string()),
    address: v.optional(v.string()),
    cityDistrict: v.optional(v.string()),
    state: v.optional(v.string()),
    pinCode: v.optional(v.string()),
    nextOfKin: v.optional(v.string()),
    relation: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, FRONT_DESK_ROLES);

    const idemKey = args.idempotencyKey?.trim() || undefined;
    if (idemKey) {
      const existing = await ctx.db
        .query("patients")
        .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idemKey))
        .unique();
      if (existing !== null) {
        return { patientId: existing._id, uhid: existing.uhid, replayed: true };
      }
    }

    const fullName = args.fullName.trim();
    if (fullName.length < 2) {
      throw new ConvexError("Patient name must be at least 2 characters.");
    }

    const mobile = validateMobile(args.mobile, true)!;
    const secondMobile = args.secondMobile
      ? validateMobile(args.secondMobile, false)
      : undefined;
    validateAge(args.ageYears, args.ageMonths, args.ageDays);

    const now = Date.now();
    const year = getIstYear(now);
    const registeredDate = toIstBusinessDate(now);
    const seq = await nextSequence(ctx, `UHID:${year}`);
    const uhid = formatUhid(year, seq);

    const category = args.category?.trim() || "GENERAL";
    const referredBy = args.referredBy?.trim() || "SELF";
    const state = args.state?.trim() || "ASSAM";

    const patientId = await ctx.db.insert("patients", {
      uhid,
      title: args.title?.trim() || undefined,
      fullName,
      mobile,
      secondMobile,
      dob: args.dob?.trim() || undefined,
      ageYears: args.ageYears,
      ageMonths: args.ageMonths,
      ageDays: args.ageDays,
      gender: args.gender,
      category,
      doctor: args.doctor?.trim() || undefined,
      referredBy,
      address: args.address?.trim() || undefined,
      cityDistrict: args.cityDistrict?.trim() || undefined,
      state,
      pinCode: args.pinCode?.trim() || undefined,
      nextOfKin: args.nextOfKin?.trim() || undefined,
      relation: args.relation?.trim() || undefined,
      duesPaise: 0,
      searchText: buildSearchText(uhid, fullName, mobile),
      isActive: true,
      registeredDate,
      version: 1,
      idempotencyKey: idemKey,
      createdBy: actor._id,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "patient.created",
      targetTable: "patients",
      targetId: patientId,
      summary: `Registered patient ${fullName} (${uhid})`,
      metadata: {
        uhid,
        via: "front_desk",
      },
    });

    return { patientId, uhid, replayed: false };
  },
});

/**
 * Updates patient demographics with optimistic version locking.
 * Never deletes patients (Rule 7).
 */
export const update = mutation({
  args: {
    patientId: v.id("patients"),
    expectedVersion: v.number(),
    title: v.optional(v.string()),
    fullName: v.string(),
    mobile: v.string(),
    secondMobile: v.optional(v.string()),
    dob: v.optional(v.string()),
    ageYears: v.number(),
    ageMonths: v.optional(v.number()),
    ageDays: v.optional(v.number()),
    gender: patientGenderValidator,
    category: v.optional(v.string()),
    doctor: v.optional(v.string()),
    referredBy: v.optional(v.string()),
    address: v.optional(v.string()),
    cityDistrict: v.optional(v.string()),
    state: v.optional(v.string()),
    pinCode: v.optional(v.string()),
    nextOfKin: v.optional(v.string()),
    relation: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, FRONT_DESK_ROLES);
    const existing = await ctx.db.get("patients", args.patientId);
    if (existing === null || !existing.isActive) {
      throw new ConvexError("PATIENT_NOT_FOUND");
    }
    if (existing.version !== args.expectedVersion) {
      throw new ConvexError("VERSION_CONFLICT");
    }

    const fullName = args.fullName.trim();
    if (fullName.length < 2) {
      throw new ConvexError("Patient name must be at least 2 characters.");
    }
    const mobile = validateMobile(args.mobile, true)!;
    const secondMobile = args.secondMobile
      ? validateMobile(args.secondMobile, false)
      : undefined;
    validateAge(args.ageYears, args.ageMonths, args.ageDays);

    const now = Date.now();
    const nextVersion = existing.version + 1;
    await ctx.db.patch("patients", args.patientId, {
      title: args.title?.trim() || undefined,
      fullName,
      mobile,
      secondMobile,
      dob: args.dob?.trim() || undefined,
      ageYears: args.ageYears,
      ageMonths: args.ageMonths,
      ageDays: args.ageDays,
      gender: args.gender,
      category: args.category?.trim() || existing.category,
      doctor: args.doctor?.trim() || undefined,
      referredBy: args.referredBy?.trim() || existing.referredBy,
      address: args.address?.trim() || undefined,
      cityDistrict: args.cityDistrict?.trim() || undefined,
      state: args.state?.trim() || existing.state,
      pinCode: args.pinCode?.trim() || undefined,
      nextOfKin: args.nextOfKin?.trim() || undefined,
      relation: args.relation?.trim() || undefined,
      searchText: buildSearchText(existing.uhid, fullName, mobile),
      version: nextVersion,
      updatedAt: now,
    });

    // Keep unsigned open orders in sync so edited gender/age/name drives accurate reports & H/L flags.
    const nextAgeLabel = formatPatientAgeLabel({
      ageYears: args.ageYears,
      ageMonths: args.ageMonths,
      ageDays: args.ageDays,
    });
    const nextReferredBy = args.referredBy?.trim() || existing.referredBy;
    const openOrders = await ctx.db
      .query("orders")
      .withIndex("by_patient_createdAt", (q) => q.eq("patientId", args.patientId))
      .order("desc")
      .take(200);
    for (const ord of openOrders) {
      if (ord.status !== "signed_off" && ord.status !== "cancelled") {
        await ctx.db.patch("orders", ord._id, {
          patientSnapshot: {
            uhid: existing.uhid,
            fullName,
            ageLabel: nextAgeLabel,
            gender: args.gender,
            mobile,
            referredBy: nextReferredBy,
          },
          updatedAt: now,
        });
      }
    }

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "patient.updated",
      targetTable: "patients",
      targetId: args.patientId,
      summary: `Updated patient ${fullName} (${existing.uhid})`,
      metadata: {
        uhid: existing.uhid,
        via: "front_desk",
      },
    });

    return { version: nextVersion };
  },
});
