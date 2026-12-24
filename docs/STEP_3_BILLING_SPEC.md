# Step 3 Spec — Services, Packages, Billing & Receipt Print

> **Scope:** Services/packages master (Admin > Services), Front Desk billing, receipt printing (`PRINT`, `PRINT NO DISC`, `Package PRINT`), and soft-cancellation.
> **Strictly follows `DESIGN.md`:** Light theme (`#F3F5F7` / `#FFFFFF` / `#0B5D6B`), single centred column (`max-w-[760px]`), one primary button (`Save and print`), zero extra palettes or chrome.

---

## 1. Convex Tables & Indexes (`convex/schema.ts`)

Add `services`, `packages`, and `bills` (keep `dailyCounters` ready for Step 6 or add in Step 3 so `bills.create`/`cancel` keep it synced in O(1)):

- **`services`**: `code` (uppercase unique via lookup), `alias?` (space-separated shorthand keywords), `name`, `department` (`"opd" | "hematology" | "biochemistry" | "microbiology" | "histopathology" | "radiology" | "procedure"`), `pricePaise` (integer >= 0), `sampleType?`, `requiresReport` (boolean), `isActive` (boolean), `sortOrder` (number), `version` (number), `updatedAt` (number).
  - Indexes: `by_code` (`["code"]`), `by_active_sort` (`["isActive", "sortOrder"]`), `by_active_dept` (`["isActive", "department", "sortOrder"]`).
- **`packages`**: `code`, `alias?`, `name`, `serviceIds` (`v.array(v.id("services"))`), `pricePaise` (integer >= 0), `isActive`, `version`, `updatedAt`.
  - Indexes: `by_code` (`["code"]`), `by_active` (`["isActive", "name"]`).
- **`bills`**: `billNo` (`BILL-YYYYMMDD-NNNN`), `labNo?` (`LAB-YYYYMMDD-NNN`, generated only if `>= 1` item has `requiresReport: true`), `patientId`, `patientSnapshot` (`{ uhid, fullName, mobile, ageLabel, gender }`), `businessDate` (IST `YYYY-MM-DD`), `items[]` (immutable snapshot with `kind`, `refId`, `code`, `name`, `department`, `quantity`, `unitPricePaise`, `lineGrossPaise`, `lineDiscountPaise`, `lineNetPaise`, `requiresReport`), `grossPaise`, `discountPaise`, `discountCategory?`, `discountApprover?`, `homeCollector?`, `remarks?`, `netPaise`, `receivedPaise`, `duePaise`, `paymentMode` (`"cash" | "upi" | "card" | "bank" | "split"`), `paymentRef?`, `hideDiscountOnPrint` (boolean), `packagePrintMode` (`"summary" | "itemized"`), `status` (`"paid" | "partial" | "cancelled"`), `cancelReason?`, `cancelledBy?`, `cancelledAt?`, `version`, `idempotencyKey`, `createdBy`, `createdAt`, `updatedAt`.
  - Indexes: `by_billNo`, `by_patient_createdAt`, `by_businessDate_status`, `by_idempotencyKey`.

---

## 2. Backend Invariants & Role Matrix

- **Roles:**
  - `services.listActive`, `packages.listActive`: `["reception", "lab", "doctor", "admin"]` (bounded `.take(200)` / `.take(100)`).
  - `services.listAll`, `services.upsertService`, `services.setServiceActive`, `packages.upsertPackage`: `["admin"]` only.
  - `bills.create`, `bills.cancel`, `bills.listByPatient`: `["reception", "admin"]` only.
- **Server price truth:** `bills.create` accepts `{ kind, serviceId | packageId, quantity, lineDiscountPaise? }` and **recomputes all prices strictly from server `services`/`packages` docs**. Never trust client-sent prices.
- **Idempotency first:** Check `by_idempotencyKey` **before** calling `nextSequence` so retries never burn `BILL` or `LAB` numbers.
- **Discount guard:** If total discount `> 0`, require non-empty `discountApprover`.
- **Dues & soft-cancel:** Never delete a bill. On `bills.create` with `duePaise > 0`, increment `patients.duesPaise`. On `bills.cancel` (requires `reason >= 5 chars` + `expectedVersion`), set `status = "cancelled"`, subtract `bill.duePaise` from `patients.duesPaise` (floor `0`), reverse `dailyCounters`, and write `auditLogs`.

---

## 3. Fake Assam Hospital Seed Catalog (`seed:seedCatalog`, idempotent)

All rates in **integer paise** (fake prototype rates only):

| Code | Name | Dept | Rate (₹) | `pricePaise` | Sample Type | Report? | Shorthand Aliases |
| :--- | :--- | :--- | ---: | ---: | :--- | :---: | :--- |
| `OPD-GEN` | OPD General Consultation | `opd` | ₹300.00 | `30000` | — | No | `consult opd doctor general` |
| `OPD-MED` | Medicine Specialist Consultation | `opd` | ₹500.00 | `50000` | — | No | `physician medicine specialist` |
| `OPD-GYN` | Gynaecology Consultation | `opd` | ₹500.00 | `50000` | — | No | `obgyn gynae maternity` |
| `OPD-PED` | Paediatrics Consultation | `opd` | ₹450.00 | `45000` | — | No | `child baby pediatric` |
| `CBC` | Complete Blood Count (CBC) | `hematology` | ₹350.00 | `35000` | EDTA Blood | Yes | `blood count hb hemogram` |
| `ESR` | Erythrocyte Sedimentation Rate (ESR) | `hematology` | ₹120.00 | `12000` | EDTA Blood | Yes | `esr sed rate` |
| `BG-RH` | Blood Grouping & Rh Typing | `hematology` | ₹150.00 | `15000` | EDTA Blood | Yes | `blood group abo rh` |
| `FBS` | Fasting Blood Sugar (FBS) | `biochemistry` | ₹100.00 | `10000` | Fluoride Plasma | Yes | `glucose fasting sugar` |
| `PPBS` | Post Prandial Blood Sugar (PPBS) | `biochemistry` | ₹100.00 | `10000` | Fluoride Plasma | Yes | `pp sugar glucose` |
| `RBS` | Random Blood Sugar (RBS) | `biochemistry` | ₹100.00 | `10000` | Fluoride Plasma | Yes | `random sugar glucose` |
| `HBA1C` | HbA1c (Glycated Hemoglobin) | `biochemistry` | ₹550.00 | `55000` | EDTA Blood | Yes | `diabetes a1c glycated` |
| `LFT` | Liver Function Test (LFT) | `biochemistry` | ₹650.00 | `65000` | Serum (SST) | Yes | `liver bilirubin sgot sgpt` |
| `KFT` | Kidney Function Test (KFT) | `biochemistry` | ₹600.00 | `60000` | Serum (SST) | Yes | `renal rft urea creatinine` |
| `LIPID` | Lipid Profile | `biochemistry` | ₹700.00 | `70000` | Serum (SST) | Yes | `cholesterol hdl ldl tg` |
| `THYROID` | Thyroid Profile (T3, T4, TSH) | `biochemistry` | ₹750.00 | `75000` | Serum (SST) | Yes | `tft t3 t4 tsh` |
| `ELEC` | Serum Electrolytes (Na, K, Cl) | `biochemistry` | ₹450.00 | `45000` | Serum (SST) | Yes | `sodium potassium chloride` |
| `URINE-RE` | Urine Routine & Microscopy | `microbiology` | ₹150.00 | `15000` | Urine | Yes | `urine routine re me` |
| `WIDAL` | Widal Test (Slide / Tube) | `microbiology` | ₹200.00 | `20000` | Serum (SST) | Yes | `typhoid fever widal` |
| `USG-ABD` | USG Whole Abdomen | `radiology` | ₹1,200.00 | `120000` | Ultrasound | Yes | `ultrasound abdomen sonography` |
| `USG-KUB` | USG KUB | `radiology` | ₹1,000.00 | `100000` | Ultrasound | Yes | `ultrasound kidney urinary` |
| `CXR-PA` | Digital X-Ray Chest PA | `radiology` | ₹450.00 | `45000` | Radiology | Yes | `chest xray x-ray` |
| `ECG` | 12-Lead ECG | `procedure` | ₹300.00 | `30000` | — | Yes | `ekg heart ecg` |
| `HISTO-SM` | Histopathology Biopsy (Small Specimen) | `histopathology` | ₹1,500.00 | `150000` | Formalin Biopsy | Yes | `biopsy gall bladder tissue` |

### Fake Diagnostic Packages
| Code | Name | Included Services | Bundle Rate (₹) | `pricePaise` |
| :--- | :--- | :--- | ---: | ---: |
| `PKG-FEVER` | Fever Screening Profile | `CBC`, `LFT`, `URINE-RE`, `WIDAL` | ₹1,100.00 | `110000` |
| `PKG-DIAB` | Diabetes Care Panel | `FBS`, `PPBS`, `HBA1C`, `KFT`, `URINE-RE` | ₹1,250.00 | `125000` |
| `PKG-BASIC` | Basic Health Checkup | `CBC`, `LFT`, `KFT`, `LIPID`, `HBA1C` | ₹2,400.00 | `240000` |
| `PKG-FULL` | Master Health Checkup | `CBC`, `LFT`, `KFT`, `LIPID`, `THYROID`, `HBA1C`, `URINE-RE`, `ECG` | ₹3,200.00 | `320000` |

---

## 4. UI Spec (Strictly Matching `DESIGN.md` Section 5)

- **Single centred column (`max-w-[760px]`):**
  1. Sticky `PatientStrip` (`Name`, `Age/Sex`, `UHID`, `Dues`).
  2. Centred **New bill** surface:
     - **"Add test or service"** search input at top (auto-focused when bill opens; `Enter` adds top match from active services + packages).
     - Line items list: code/name, editable quantity (`tabular-nums`), line amount, quiet `Remove` button.
     - Quiet **`Add discount`** link (collapsed by default) revealing discount amount, category, and required approver.
     - Quiet **`Remarks / home collector`** toggle (collapsed by default).
     - **Total** prominently above payment.
     - **Payment mode** (`Cash`, `UPI`, `Card`, `Bank`, `Split`) and **Received** side by side. `Received` auto-fills with Total while staying editable; if `< Total`, show Due in amber (`#9A3D08` on `#FEF6EA`).
     - Subtle checkboxes/toggles for **`Hide discount on print`** (`PRINT NO DISC`) and **`Package print (Summary / Itemized)`**.
     - One primary button: **`Save and print`** (`Ctrl+Enter` triggers it).
  3. **Recent bills** collapsed below as a single quiet toggle row (reprint + soft-cancel with reason).
- **Admin > Services tab:** Add as a clean tab beside Staff & Audit log in `AdminPage.tsx` (paginated list, create/edit service, activate/deactivate, integer paise input).

---

## 5. Step 3 `convex-test` Checklist (`tests/billing.test.ts`)
1. `lab` and `doctor` are rejected (`FORBIDDEN`) on `bills.create` and `services.upsertService`; `reception` and `admin` can bill; only `admin` can manage services/packages.
2. `bills.create` recomputes prices strictly from server `services`/`packages` docs and rejects non-integer or negative paise.
3. Discount `> 0` without `discountApprover` throws a validation error.
4. `idempotencyKey` replay returns identical `billNo` and `labNo` without incrementing `sequences`.
5. Consult-only bill generates `BILL-YYYYMMDD-NNNN` with `labNo: undefined`; bill with `CBC` generates both `BILL-*` and `LAB-*`.
6. Partial payment updates `patients.duesPaise` and `dailyCounters`; `bills.cancel` reverses both and logs `bill.cancelled` in `auditLogs`.
