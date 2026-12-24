# Step 5 Spec — Clinical Templates, Result Entry, Doctor Sign-Off & Amendments

> **Scope:** Rich-text report templates (including simple tables for blood tests and structured narrative templates for histopathology & ultrasound, per `AGENTS.md`), lab draft entry, **doctor-only sign-off**, immutable signed versions with logged amendments, and clean A4 report printing.
> **Hard Legal & Architecture Rules:**
> - **Only `doctor` can sign off or amend** (`requireDoctorForSignOff` — even `admin` is hard-blocked).
> - **Never silently edit a signed report** — amending creates a new logged version (`v2`, `v3`, ...) while preserving `v1` verbatim.
> - **Admin-editable templates** stored in Convex (`reportTemplates`) so hospital staff can customize templates without code changes.

---

## 1. Convex Schema Additions (`convex/schema.ts`)

```ts
reportTemplates: defineTable({
  code: v.string(), // e.g. "TPL-CBC", "TPL-LFT", "TPL-HISTO-GB", "TPL-USG-ABD"
  name: v.string(),
  department: serviceDepartmentValidator,
  serviceCode: v.optional(v.string()), // Default template for matching service
  contentHtml: v.string(), // Clean sanitized HTML (simple table or structured headings)
  isActive: v.boolean(),
  version: v.number(),
  updatedAt: v.number(),
})
  .index("by_code", ["code"])
  .index("by_active_dept", ["isActive", "department"])
  .index("by_serviceCode", ["serviceCode", "isActive"]);

reportVersions: defineTable({
  orderId: v.id("orders"),
  versionNumber: v.number(), // 1, 2, 3... strictly monotonic
  previousVersionId: v.optional(v.id("reportVersions")),
  status: v.union(v.literal("draft"), v.literal("signed_off")),
  isAmendment: v.boolean(),
  amendmentReason: v.optional(v.string()),
  templateCode: v.optional(v.string()),
  contentHtml: v.string(),
  enteredBy: v.id("users"),
  enteredByName: v.string(),
  enteredAt: v.number(),
  signedOffBy: v.optional(v.id("users")),
  signedOffByName: v.optional(v.string()),
  signedOffAt: v.optional(v.number()),
}).index("by_order_version", ["orderId", "versionNumber"]);
```

---

## 2. Ready-to-Seed Clinical Report Templates (Fake Prototype Defaults)

> All reference ranges below are standard adult Indian clinical reference defaults for prototype demonstration only — confirm final intervals and methods with the hospital pathologist before live use.

### A. Blood Test Table Templates

#### 1. `TPL-CBC` — Complete Blood Count (`hematology`, `serviceCode: "CBC"`)
| Parameter | Result | Unit | Biological Reference Interval |
| :--- | :--- | :--- | :--- |
| Hemoglobin (Hb) | | g/dL | M: 13.0 – 17.0 \| F: 12.0 – 15.0 |
| Total Leukocyte Count (TLC / WBC) | | /µL | 4,000 – 11,000 |
| Red Blood Cell Count (RBC) | | million/µL | M: 4.5 – 5.5 \| F: 3.8 – 4.8 |
| Packed Cell Volume (PCV / HCT) | | % | M: 40 – 50 \| F: 36 – 46 |
| MCV | | fL | 83 – 101 |
| MCH | | pg | 27 – 32 |
| MCHC | | g/dL | 31.5 – 34.5 |
| Platelet Count | | /µL | 1,50,000 – 4,10,000 |
| Neutrophils | | % | 40 – 80 |
| Lymphocytes | | % | 20 – 40 |
| Monocytes | | % | 2 – 10 |
| Eosinophils | | % | 1 – 6 |
| Basophils | | % | 0 – 2 |

*Method: Automated Hematology Analyzer (EDTA Whole Blood)*

#### 2. `TPL-LFT` — Liver Function Test (`biochemistry`, `serviceCode: "LFT"`)
| Parameter | Result | Unit | Biological Reference Interval |
| :--- | :--- | :--- | :--- |
| Total Bilirubin | | mg/dL | 0.2 – 1.2 |
| Direct (Conjugated) Bilirubin | | mg/dL | 0.0 – 0.3 |
| Indirect Bilirubin | | mg/dL | 0.2 – 0.9 |
| SGOT (AST) | | U/L | Up to 40 |
| SGPT (ALT) | | U/L | Up to 41 |
| Alkaline Phosphatase (ALP) | | U/L | 40 – 130 |
| Total Protein | | g/dL | 6.4 – 8.3 |
| Serum Albumin | | g/dL | 3.5 – 5.2 |
| Serum Globulin | | g/dL | 2.0 – 3.5 |
| A/G Ratio | | ratio | 1.1 – 2.2 |

#### 3. `TPL-KFT` — Kidney Function Test (`biochemistry`, `serviceCode: "KFT"`)
| Parameter | Result | Unit | Biological Reference Interval |
| :--- | :--- | :--- | :--- |
| Blood Urea | | mg/dL | 15 – 45 |
| Blood Urea Nitrogen (BUN) | | mg/dL | 7 – 20 |
| Serum Creatinine | | mg/dL | M: 0.7 – 1.3 \| F: 0.6 – 1.1 |
| Serum Uric Acid | | mg/dL | M: 3.5 – 7.2 \| F: 2.6 – 6.0 |
| Serum Sodium (Na+) | | mmol/L | 136 – 145 |
| Serum Potassium (K+) | | mmol/L | 3.5 – 5.1 |

#### 4. `TPL-LIPID` — Lipid Profile (`biochemistry`, `serviceCode: "LIPID"`)
| Parameter | Result | Unit | Desirable Reference Interval |
| :--- | :--- | :--- | :--- |
| Total Cholesterol | | mg/dL | < 200 |
| Serum Triglycerides | | mg/dL | < 150 |
| HDL Cholesterol | | mg/dL | > 40 (M) \| > 50 (F) |
| LDL Cholesterol | | mg/dL | < 100 (Optimal) |
| VLDL Cholesterol | | mg/dL | < 30 |
| Total Cholesterol / HDL Ratio | | ratio | < 4.5 |

#### 5. `TPL-THYROID` — Thyroid Profile (`biochemistry`, `serviceCode: "THYROID"`)
| Parameter | Result | Unit | Biological Reference Interval |
| :--- | :--- | :--- | :--- |
| Total T3 | | ng/mL | 0.8 – 2.0 |
| Total T4 | | µg/dL | 5.1 – 14.1 |
| TSH (Ultrasensitive) | | µIU/mL | 0.27 – 4.20 |

#### 6. `TPL-URINE` — Urine Routine & Microscopy (`microbiology`, `serviceCode: "URINE-RE"`)
| Parameter | Result | Reference |
| :--- | :--- | :--- |
| Colour / Appearance | Pale Yellow / Clear | Pale Yellow / Clear |
| Specific Gravity | | 1.005 – 1.030 |
| pH | | 5.0 – 8.0 |
| Urine Protein (Albumin) | Nil | Nil |
| Urine Glucose (Sugar) | Nil | Nil |
| Ketone Bodies | Nil | Nil |
| Pus Cells (WBC) | /hpf | 0 – 5 /hpf |
| Red Blood Cells (RBC) | /hpf | 0 – 2 /hpf |
| Epithelial Cells | /hpf | 0 – 5 /hpf |
| Casts / Crystals | Absent | Absent |

---

### B. Narrative Rich-Text Templates (Histopathology & Radiology)

#### 7. `TPL-HISTO-SM` — Histopathology Biopsy (`histopathology`, `serviceCode: "HISTO-SM"`)
```html
<h3>Specimen</h3>
<p>[Enter specimen received in 10% buffered formalin]</p>
<h3>Gross Findings</h3>
<p>[Describe dimensions, external surface, cut surface, and wall thickness]</p>
<h3>Section</h3>
<p>[Representative sections submitted for routine paraffin processing and H&amp;E staining]</p>
<h3>Microscopic Findings</h3>
<p>[Describe mucosal architecture, inflammatory infiltrate, cellular atypia, or margins]</p>
<h3>Diagnosis</h3>
<p><strong>[FINAL HISTOPATHOLOGICAL DIAGNOSIS]</strong></p>
```

#### 8. `TPL-USG-ABD` — USG Whole Abdomen (`radiology`, `serviceCode: "USG-ABD"`)
```html
<p><strong>Liver:</strong> Normal in size and echotexture. No focal lesion seen. Intrahepatic biliary radicles are not dilated.</p>
<p><strong>Gall Bladder:</strong> Normally distended with normal wall thickness. No calculus or mass lesion seen.</p>
<p><strong>Common Bile Duct &amp; Portal Vein:</strong> Normal in calibre.</p>
<p><strong>Pancreas &amp; Spleen:</strong> Normal in size and echotexture. No focal lesion.</p>
<p><strong>Kidneys:</strong> Both kidneys are normal in size, shape, and echotexture with preserved corticomedullary differentiation. No calculus or hydronephrosis.</p>
<p><strong>Urinary Bladder:</strong> Well distended with normal wall thickness. No intraluminal calculus or mass.</p>
<p><strong>Peritoneum:</strong> No free fluid seen in the peritoneal cavity.</p>
<h3>Impression</h3>
<p><strong>Normal sonographic study of the whole abdomen.</strong></p>
```

#### 9. `TPL-CXR-PA` — Digital X-Ray Chest PA (`radiology`, `serviceCode: "CXR-PA"`)
```html
<p><strong>Lung Fields:</strong> Both lung fields are clear. No focal consolidation, collapse, or mass lesion seen.</p>
<p><strong>Hila &amp; Mediastinum:</strong> Trachea is central. Mediastinal and hilar contours appear normal.</p>
<p><strong>Heart:</strong> Cardiothoracic ratio is within normal limits.</p>
<p><strong>Pleura &amp; Diaphragm:</strong> Both domes of diaphragm are smooth. Costophrenic angles are clear.</p>
<p><strong>Bony Cage:</strong> Visualized ribs and thoracic spine appear normal.</p>
<h3>Impression</h3>
<p><strong>No significant radiographic abnormality detected.</strong></p>
```

---

## 3. Mutation & Security Contracts (`convex/reports.ts`)

1. **`reports.saveDraft`** (`["lab", "doctor"]` — never `reception`; `admin` read-only):
   - Allowed only while `order.status` is `"sample_collected"` or `"draft_entered"`.
   - Checks `expectedVersion` on `order`. Patches existing draft `reportVersions` row or inserts `versionNumber: 1`. Sets `order.status = "draft_entered"`.
2. **`reports.signOff`** (`requireDoctorForSignOff` — **`doctor` ONLY**, throws `FORBIDDEN` for `admin`, `lab`, `reception`):
   - Checks `expectedVersion`. Requires non-empty `contentHtml`.
   - Locks the draft `reportVersions` doc to `status: "signed_off"`, stamps `signedOffBy`, `signedOffByName`, `signedOffAt = Date.now()`.
   - Updates `order.status = "signed_off"`, `signedOffAt`, `signedOffBy`, `signedOffByName`, `version + 1`.
   - Logs `report.signed_off` in `auditLogs`.
3. **`reports.amendSignedReport`** (`requireDoctorForSignOff` — **`doctor` ONLY**):
   - Requires `order.status === "signed_off"`, `expectedVersion`, and `amendmentReason` (`>= 5 chars`).
   - **Never mutates previous `reportVersions` row.** Inserts a new `reportVersions` row (`versionNumber: prev + 1`, `previousVersionId`, `isAmendment: true`, `amendmentReason`, `status: "signed_off"`).
   - Updates `order.version + 1` and writes `report.amended` to `auditLogs`.
4. **A4 Report Print (`@media print`):**
   - Header: Hospital name, patient strip (`Name`, `Age/Sex`, `UHID`, `Ref By`, `Lab No`, `Sample Time`, `Report Time`).
   - Toggle: **Digital letterhead** vs **Pre-printed letterhead** (adds configurable top margin `mm` in `@media print`).
   - If `isAmendment === true`, clearly stamp `AMENDED REPORT (vN)` + reason + original/amended timestamps.
   - Footer: Authorized Signatory (`Dr. Name`, qualification/reg no.) + `"End of Report"`.

---

## 4. Step 5 `convex-test` Checklist (`tests/reports.test.ts`)
1. `lab` can save a draft, but `lab.mutation(api.reports.signOff, ...)` rejects with `FORBIDDEN`.
2. `admin.mutation(api.reports.signOff, ...)` and `admin.mutation(api.reports.amendSignedReport, ...)` reject with `FORBIDDEN`.
3. `doctor` signs off `v1` → `order.status` becomes `"signed_off"` and `saveDraft` is now rejected on that order.
4. `doctor` amends signed report with a reason → `v1` document remains byte-for-byte unchanged, `v2` is created with `previousVersionId === v1._id`, `isAmendment === true`, and `auditLogs` records `report.amended`.
5. `admin` can create/edit `reportTemplates`; `lab` and `doctor` can read active templates but cannot edit them.
