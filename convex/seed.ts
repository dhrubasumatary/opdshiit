import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { env, internalMutation } from "./_generated/server";
import { createStaffAccount } from "./lib/accounts";
import { type AppRole } from "./lib/constants";
import { type ServiceDepartment } from "./schema";

const INITIAL_USERS: ReadonlyArray<{
  name: string;
  username: string;
  role: AppRole;
}> = [
  { name: "Ananya Das (Admin)", username: "admin", role: "admin" },
  { name: "Rahul Bora (Reception)", username: "reception", role: "reception" },
  { name: "Priya Kalita (Lab)", username: "lab", role: "lab" },
  { name: "Dr. Vikram Sen (Doctor)", username: "doctor", role: "doctor" },
];

const SEED_SERVICES: ReadonlyArray<{
  code: string;
  name: string;
  department: ServiceDepartment;
  pricePaise: number;
  sampleType?: string;
  requiresReport: boolean;
  alias: string;
  sortOrder: number;
}> = [
  { code: "OPD-GEN", name: "OPD General Consultation", department: "opd", pricePaise: 30000, requiresReport: false, alias: "consult opd doctor general", sortOrder: 10 },
  { code: "OPD-MED", name: "Medicine Specialist Consultation", department: "opd", pricePaise: 50000, requiresReport: false, alias: "physician medicine specialist", sortOrder: 20 },
  { code: "OPD-GYN", name: "Gynaecology Consultation", department: "opd", pricePaise: 50000, requiresReport: false, alias: "obgyn gynae maternity", sortOrder: 30 },
  { code: "OPD-PED", name: "Paediatrics Consultation", department: "opd", pricePaise: 45000, requiresReport: false, alias: "child baby pediatric", sortOrder: 40 },
  { code: "CBC", name: "Complete Blood Count (CBC)", department: "hematology", pricePaise: 35000, sampleType: "EDTA Blood", requiresReport: true, alias: "blood count hb hemogram", sortOrder: 50 },
  { code: "ESR", name: "Erythrocyte Sedimentation Rate (ESR)", department: "hematology", pricePaise: 12000, sampleType: "EDTA Blood", requiresReport: true, alias: "esr sed rate", sortOrder: 60 },
  { code: "BG-RH", name: "Blood Grouping & Rh Typing", department: "hematology", pricePaise: 15000, sampleType: "EDTA Blood", requiresReport: true, alias: "blood group abo rh", sortOrder: 70 },
  { code: "FBS", name: "Fasting Blood Sugar (FBS)", department: "biochemistry", pricePaise: 10000, sampleType: "Fluoride Plasma", requiresReport: true, alias: "glucose fasting sugar", sortOrder: 80 },
  { code: "PPBS", name: "Post Prandial Blood Sugar (PPBS)", department: "biochemistry", pricePaise: 10000, sampleType: "Fluoride Plasma", requiresReport: true, alias: "pp sugar glucose", sortOrder: 90 },
  { code: "RBS", name: "Random Blood Sugar (RBS)", department: "biochemistry", pricePaise: 10000, sampleType: "Fluoride Plasma", requiresReport: true, alias: "random sugar glucose", sortOrder: 100 },
  { code: "HBA1C", name: "HbA1c (Glycated Hemoglobin)", department: "biochemistry", pricePaise: 55000, sampleType: "EDTA Blood", requiresReport: true, alias: "diabetes a1c glycated", sortOrder: 110 },
  { code: "LFT", name: "Liver Function Test (LFT)", department: "biochemistry", pricePaise: 65000, sampleType: "Serum (SST)", requiresReport: true, alias: "liver bilirubin sgot sgpt", sortOrder: 120 },
  { code: "KFT", name: "Kidney Function Test (KFT)", department: "biochemistry", pricePaise: 60000, sampleType: "Serum (SST)", requiresReport: true, alias: "renal rft urea creatinine", sortOrder: 130 },
  { code: "LIPID", name: "Lipid Profile", department: "biochemistry", pricePaise: 70000, sampleType: "Serum (SST)", requiresReport: true, alias: "cholesterol hdl ldl tg", sortOrder: 140 },
  { code: "THYROID", name: "Thyroid Profile (T3, T4, TSH)", department: "biochemistry", pricePaise: 75000, sampleType: "Serum (SST)", requiresReport: true, alias: "tft t3 t4 tsh", sortOrder: 150 },
  { code: "ELEC", name: "Serum Electrolytes (Na, K, Cl)", department: "biochemistry", pricePaise: 45000, sampleType: "Serum (SST)", requiresReport: true, alias: "sodium potassium chloride", sortOrder: 160 },
  { code: "URINE-RE", name: "Urine Routine & Microscopy", department: "microbiology", pricePaise: 15000, sampleType: "Urine", requiresReport: true, alias: "urine routine re me", sortOrder: 170 },
  { code: "WIDAL", name: "Widal Test (Slide / Tube)", department: "microbiology", pricePaise: 20000, sampleType: "Serum (SST)", requiresReport: true, alias: "typhoid fever widal", sortOrder: 180 },
  { code: "USG-ABD", name: "USG Whole Abdomen", department: "radiology", pricePaise: 120000, sampleType: "Ultrasound", requiresReport: true, alias: "ultrasound abdomen sonography", sortOrder: 190 },
  { code: "USG-KUB", name: "USG KUB", department: "radiology", pricePaise: 100000, sampleType: "Ultrasound", requiresReport: true, alias: "ultrasound kidney urinary", sortOrder: 200 },
  { code: "CXR-PA", name: "Digital X-Ray Chest PA", department: "radiology", pricePaise: 45000, sampleType: "Radiology", requiresReport: true, alias: "chest xray x-ray", sortOrder: 210 },
  { code: "ECG", name: "12-Lead ECG", department: "procedure", pricePaise: 30000, requiresReport: true, alias: "ekg heart ecg", sortOrder: 220 },
  { code: "HISTO-SM", name: "Histopathology Biopsy (Small Specimen)", department: "histopathology", pricePaise: 150000, sampleType: "Formalin Biopsy", requiresReport: true, alias: "biopsy gall bladder tissue", sortOrder: 230 },
];

const SEED_PACKAGES: ReadonlyArray<{
  code: string;
  name: string;
  serviceCodes: ReadonlyArray<string>;
  pricePaise: number;
  alias: string;
}> = [
  { code: "PKG-FEVER", name: "Fever Screening Profile", serviceCodes: ["CBC", "LFT", "URINE-RE", "WIDAL"], pricePaise: 110000, alias: "fever profile package" },
  { code: "PKG-DIAB", name: "Diabetes Care Panel", serviceCodes: ["FBS", "PPBS", "HBA1C", "KFT", "URINE-RE"], pricePaise: 125000, alias: "diabetes sugar panel package" },
  { code: "PKG-BASIC", name: "Basic Health Checkup", serviceCodes: ["CBC", "LFT", "KFT", "LIPID", "HBA1C"], pricePaise: 240000, alias: "basic health checkup package" },
  { code: "PKG-FULL", name: "Master Health Checkup", serviceCodes: ["CBC", "LFT", "KFT", "LIPID", "THYROID", "HBA1C", "URINE-RE", "ECG"], pricePaise: 320000, alias: "master full health checkup package" },
];

/**
 * Seeds fake admin, reception, lab, and doctor users idempotently.
 */
export const seedInitialUsers = internalMutation({
  args: {
    password: v.optional(v.string()),
  },
  returns: v.array(
    v.object({
      username: v.string(),
      role: v.string(),
      status: v.union(v.literal("created"), v.literal("skipped")),
    })
  ),
  handler: async (ctx, args) => {
    const password = args.password ?? env.SEED_USER_PASSWORD;
    if (!password) {
      throw new ConvexError(
        "Missing password. Pass {\"password\":\"...\"} to npx convex run seed:seedInitialUsers or set SEED_USER_PASSWORD via npx convex env set."
      );
    }

    const results: Array<{
      username: string;
      role: string;
      status: "created" | "skipped";
    }> = [];

    for (const user of INITIAL_USERS) {
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", user.username))
        .unique();

      if (existing !== null) {
        results.push({
          username: user.username,
          role: user.role,
          status: "skipped",
        });
        continue;
      }

      await createStaffAccount(ctx, {
        name: user.name,
        username: user.username,
        password,
        role: user.role,
        actorName: "System (seed)",
        via: "seed_script",
      });

      results.push({
        username: user.username,
        role: user.role,
        status: "created",
      });
    }

    return results;
  },
});

/**
 * Seeds the fake Assam hospital service & package catalog idempotently.
 */
export const seedCatalog = internalMutation({
  args: {},
  returns: v.object({
    servicesCreated: v.number(),
    servicesSkipped: v.number(),
    packagesCreated: v.number(),
    packagesSkipped: v.number(),
  }),
  handler: async (ctx) => {
    const now = Date.now();
    const serviceIdByCode = new Map<string, Id<"services">>();
    let servicesCreated = 0;
    let servicesSkipped = 0;

    for (const svc of SEED_SERVICES) {
      const existing = await ctx.db
        .query("services")
        .withIndex("by_code", (q) => q.eq("code", svc.code))
        .unique();
      if (existing !== null) {
        serviceIdByCode.set(svc.code, existing._id);
        servicesSkipped += 1;
        continue;
      }
      const id = await ctx.db.insert("services", {
        code: svc.code,
        alias: svc.alias,
        name: svc.name,
        department: svc.department,
        pricePaise: svc.pricePaise,
        sampleType: svc.sampleType,
        requiresReport: svc.requiresReport,
        isActive: true,
        sortOrder: svc.sortOrder,
        version: 1,
        updatedAt: now,
      });
      serviceIdByCode.set(svc.code, id);
      servicesCreated += 1;
    }

    let packagesCreated = 0;
    let packagesSkipped = 0;

    for (const pkg of SEED_PACKAGES) {
      const existing = await ctx.db
        .query("packages")
        .withIndex("by_code", (q) => q.eq("code", pkg.code))
        .unique();
      if (existing !== null) {
        packagesSkipped += 1;
        continue;
      }
      const serviceIds = pkg.serviceCodes
        .map((code) => serviceIdByCode.get(code))
        .filter((id): id is Id<"services"> => id !== undefined);
      await ctx.db.insert("packages", {
        code: pkg.code,
        alias: pkg.alias,
        name: pkg.name,
        serviceIds,
        pricePaise: pkg.pricePaise,
        isActive: true,
        version: 1,
        updatedAt: now,
      });
      packagesCreated += 1;
    }

    return {
      servicesCreated,
      servicesSkipped,
      packagesCreated,
      packagesSkipped,
    };
  },
});
