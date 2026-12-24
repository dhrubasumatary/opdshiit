import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { env, internalMutation } from "./_generated/server";
import { createStaffAccount } from "./lib/accounts";
import { type AppRole } from "./lib/constants";
import { DEFAULT_FACILITY_SETTINGS } from "./facility";
import { type ServiceDepartment } from "./schema";

const INITIAL_USERS: ReadonlyArray<{
  name: string;
  username: string;
  role: AppRole;
}> = [
  { name: "Ananya Das", username: "admin", role: "admin" },
  { name: "Rahul Bora", username: "reception", role: "reception" },
  { name: "Priya Kalita", username: "lab", role: "lab" },
  { name: "Dr. Vikram Sen", username: "doctor", role: "doctor" },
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

const SEED_TEMPLATES: ReadonlyArray<{
  code: string;
  name: string;
  department: ServiceDepartment;
  serviceCode: string;
  contentHtml: string;
}> = [
  {
    code: "TPL-CBC",
    name: "Complete Blood Count (CBC)",
    department: "hematology",
    serviceCode: "CBC",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Hemoglobin (Hb)</td><td></td><td>g/dL</td><td>M: 13.0 – 17.0 | F: 12.0 – 15.0</td></tr>
<tr><td>Total Leukocyte Count (TLC / WBC)</td><td></td><td>/µL</td><td>4,000 – 11,000</td></tr>
<tr><td>Red Blood Cell Count (RBC)</td><td></td><td>million/µL</td><td>M: 4.5 – 5.5 | F: 3.8 – 4.8</td></tr>
<tr><td>Packed Cell Volume (PCV / HCT)</td><td></td><td>%</td><td>M: 40 – 50 | F: 36 – 46</td></tr>
<tr><td>MCV</td><td></td><td>fL</td><td>83 – 101</td></tr>
<tr><td>MCH</td><td></td><td>pg</td><td>27 – 32</td></tr>
<tr><td>MCHC</td><td></td><td>g/dL</td><td>31.5 – 34.5</td></tr>
<tr><td>Platelet Count</td><td></td><td>/µL</td><td>1,50,000 – 4,10,000</td></tr>
<tr><td>Neutrophils</td><td></td><td>%</td><td>40 – 80</td></tr>
<tr><td>Lymphocytes</td><td></td><td>%</td><td>20 – 40</td></tr>
<tr><td>Monocytes</td><td></td><td>%</td><td>2 – 10</td></tr>
<tr><td>Eosinophils</td><td></td><td>%</td><td>1 – 6</td></tr>
<tr><td>Basophils</td><td></td><td>%</td><td>0 – 2</td></tr>
</tbody>
</table>
<p><em>Method: Automated Hematology Analyzer (EDTA Whole Blood)</em></p>`,
  },
  {
    code: "TPL-LFT",
    name: "Liver Function Test (LFT)",
    department: "biochemistry",
    serviceCode: "LFT",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Total Bilirubin</td><td></td><td>mg/dL</td><td>0.2 – 1.2</td></tr>
<tr><td>Direct (Conjugated) Bilirubin</td><td></td><td>mg/dL</td><td>0.0 – 0.3</td></tr>
<tr><td>Indirect Bilirubin</td><td></td><td>mg/dL</td><td>0.2 – 0.9</td></tr>
<tr><td>SGOT (AST)</td><td></td><td>U/L</td><td>Up to 40</td></tr>
<tr><td>SGPT (ALT)</td><td></td><td>U/L</td><td>Up to 41</td></tr>
<tr><td>Alkaline Phosphatase (ALP)</td><td></td><td>U/L</td><td>40 – 130</td></tr>
<tr><td>Total Protein</td><td></td><td>g/dL</td><td>6.4 – 8.3</td></tr>
<tr><td>Serum Albumin</td><td></td><td>g/dL</td><td>3.5 – 5.2</td></tr>
<tr><td>Serum Globulin</td><td></td><td>g/dL</td><td>2.0 – 3.5</td></tr>
<tr><td>A/G Ratio</td><td></td><td>ratio</td><td>1.1 – 2.2</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-KFT",
    name: "Kidney Function Test (KFT)",
    department: "biochemistry",
    serviceCode: "KFT",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Blood Urea</td><td></td><td>mg/dL</td><td>15 – 45</td></tr>
<tr><td>Blood Urea Nitrogen (BUN)</td><td></td><td>mg/dL</td><td>7 – 20</td></tr>
<tr><td>Serum Creatinine</td><td></td><td>mg/dL</td><td>M: 0.7 – 1.3 | F: 0.6 – 1.1</td></tr>
<tr><td>Serum Uric Acid</td><td></td><td>mg/dL</td><td>M: 3.5 – 7.2 | F: 2.6 – 6.0</td></tr>
<tr><td>Serum Sodium (Na⁺)</td><td></td><td>mmol/L</td><td>136 – 145</td></tr>
<tr><td>Serum Potassium (K⁺)</td><td></td><td>mmol/L</td><td>3.5 – 5.1</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-LIPID",
    name: "Lipid Profile",
    department: "biochemistry",
    serviceCode: "LIPID",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Desirable Reference Interval</th></tr></thead>
<tbody>
<tr><td>Total Cholesterol</td><td></td><td>mg/dL</td><td>&lt; 200</td></tr>
<tr><td>Serum Triglycerides</td><td></td><td>mg/dL</td><td>&lt; 150</td></tr>
<tr><td>HDL Cholesterol</td><td></td><td>mg/dL</td><td>&gt; 40 (M) | &gt; 50 (F)</td></tr>
<tr><td>LDL Cholesterol</td><td></td><td>mg/dL</td><td>&lt; 100 (Optimal)</td></tr>
<tr><td>VLDL Cholesterol</td><td></td><td>mg/dL</td><td>&lt; 30</td></tr>
<tr><td>Total Cholesterol / HDL Ratio</td><td></td><td>ratio</td><td>&lt; 4.5</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-THYROID",
    name: "Thyroid Profile (T3, T4, TSH)",
    department: "biochemistry",
    serviceCode: "THYROID",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Total T3</td><td></td><td>ng/mL</td><td>0.8 – 2.0</td></tr>
<tr><td>Total T4</td><td></td><td>µg/dL</td><td>5.1 – 14.1</td></tr>
<tr><td>TSH (Ultrasensitive)</td><td></td><td>µIU/mL</td><td>0.27 – 4.20</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-URINE",
    name: "Urine Routine & Microscopy",
    department: "microbiology",
    serviceCode: "URINE-RE",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Colour / Appearance</td><td></td><td>—</td><td>Pale Yellow / Clear</td></tr>
<tr><td>Specific Gravity</td><td></td><td>—</td><td>1.005 – 1.030</td></tr>
<tr><td>pH</td><td></td><td>—</td><td>5.0 – 8.0</td></tr>
<tr><td>Urine Protein (Albumin)</td><td></td><td>—</td><td>Nil</td></tr>
<tr><td>Urine Glucose (Sugar)</td><td></td><td>—</td><td>Nil</td></tr>
<tr><td>Ketone Bodies</td><td></td><td>—</td><td>Nil</td></tr>
<tr><td>Pus Cells (WBC)</td><td></td><td>/hpf</td><td>0 – 5</td></tr>
<tr><td>Red Blood Cells (RBC)</td><td></td><td>/hpf</td><td>0 – 2</td></tr>
<tr><td>Epithelial Cells</td><td></td><td>/hpf</td><td>0 – 5</td></tr>
<tr><td>Casts / Crystals</td><td></td><td>—</td><td>Absent</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-HISTO-SM",
    name: "Histopathology Biopsy (Small Specimen)",
    department: "histopathology",
    serviceCode: "HISTO-SM",
    contentHtml: `<h3>Specimen</h3>
<p>[Enter specimen received in 10% buffered formalin]</p>
<h3>Gross Findings</h3>
<p>[Describe dimensions, external surface, cut surface, and wall thickness]</p>
<h3>Section</h3>
<p>[Representative sections submitted for routine paraffin processing and H&amp;E staining]</p>
<h3>Microscopic Findings</h3>
<p>[Describe mucosal architecture, inflammatory infiltrate, cellular atypia, or margins]</p>
<h3>Diagnosis</h3>
<p><strong>[FINAL HISTOPATHOLOGICAL DIAGNOSIS]</strong></p>`,
  },
  {
    code: "TPL-USG-ABD",
    name: "USG Whole Abdomen",
    department: "radiology",
    serviceCode: "USG-ABD",
    contentHtml: `<p><strong>Liver:</strong> Normal in size and echotexture. No focal lesion seen. Intrahepatic biliary radicles are not dilated.</p>
<p><strong>Gall Bladder:</strong> Normally distended with normal wall thickness. No calculus or mass lesion seen.</p>
<p><strong>Common Bile Duct &amp; Portal Vein:</strong> Normal in calibre.</p>
<p><strong>Pancreas &amp; Spleen:</strong> Normal in size and echotexture. No focal lesion.</p>
<p><strong>Kidneys:</strong> Both kidneys are normal in size, shape, and echotexture with preserved corticomedullary differentiation. No calculus or hydronephrosis.</p>
<p><strong>Urinary Bladder:</strong> Well distended with normal wall thickness. No intraluminal calculus or mass.</p>
<p><strong>Peritoneum:</strong> No free fluid seen in the peritoneal cavity.</p>
<h3>Impression</h3>
<p><strong>Normal sonographic study of the whole abdomen.</strong></p>`,
  },
  {
    code: "TPL-CXR-PA",
    name: "Digital X-Ray Chest PA",
    department: "radiology",
    serviceCode: "CXR-PA",
    contentHtml: `<p><strong>Lung Fields:</strong> Both lung fields are clear. No focal consolidation, collapse, or mass lesion seen.</p>
<p><strong>Hila &amp; Mediastinum:</strong> Trachea is central. Mediastinal and hilar contours appear normal.</p>
<p><strong>Heart:</strong> Cardiothoracic ratio is within normal limits.</p>
<p><strong>Pleura &amp; Diaphragm:</strong> Both domes of diaphragm are smooth. Costophrenic angles are clear.</p>
<p><strong>Bony Cage:</strong> Visualized ribs and thoracic spine appear normal.</p>
<h3>Impression</h3>
<p><strong>No significant radiographic abnormality detected.</strong></p>`,
  },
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
        if (
          user.role === "doctor" &&
          (!existing.qualification || !existing.registrationNo)
        ) {
          await ctx.db.patch("users", existing._id, {
            qualification: existing.qualification || "MD Pathology",
            registrationNo: existing.registrationNo || "AMC-2019-04821",
            updatedAt: Date.now(),
          });
        }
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
        qualification: user.role === "doctor" ? "MD Pathology" : undefined,
        registrationNo: user.role === "doctor" ? "AMC-2019-04821" : undefined,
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

/**
 * Seeds the 9 fake clinical report templates idempotently.
 */
export const seedTemplates = internalMutation({
  args: {},
  returns: v.object({
    created: v.number(),
    skipped: v.number(),
  }),
  handler: async (ctx) => {
    const now = Date.now();
    let created = 0;
    let skipped = 0;

    for (const tpl of SEED_TEMPLATES) {
      const existing = await ctx.db
        .query("reportTemplates")
        .withIndex("by_code", (q) => q.eq("code", tpl.code))
        .unique();
      if (existing !== null) {
        skipped += 1;
        continue;
      }
      await ctx.db.insert("reportTemplates", {
        code: tpl.code,
        name: tpl.name,
        department: tpl.department,
        serviceCode: tpl.serviceCode,
        contentHtml: tpl.contentHtml,
        isActive: true,
        version: 1,
        updatedAt: now,
      });
      created += 1;
    }

    return { created, skipped };
  },
});

/**
 * Seeds clearly fake hospital branding & print defaults idempotently.
 */
export const seedFacilitySettings = internalMutation({
  args: {},
  returns: v.object({
    status: v.union(v.literal("created"), v.literal("skipped")),
  }),
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("facilitySettings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();
    if (existing !== null) {
      return { status: "skipped" as const };
    }
    await ctx.db.insert("facilitySettings", {
      ...DEFAULT_FACILITY_SETTINGS,
      updatedAt: Date.now(),
    });
    return { status: "created" as const };
  },
});
