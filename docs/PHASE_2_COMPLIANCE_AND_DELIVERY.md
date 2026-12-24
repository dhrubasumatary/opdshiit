# Phase 2 Spec — Compliance, QR Verification, WhatsApp Dispatch & Barcodes

> **Purpose:** Ready-to-implement Phase 2 specification for the items deferred in `AGENTS.md` pending hospital confirmation during the prototype demo (see `docs/HOSPITAL_DEMO_PLAYBOOK.md`).
> **Jurisdiction:** Assam, India (2026–2027 rules).

---

## 1. PCPNDT Form F Hard Gate (Ultrasound / Radiology)

### Legal Baseline (India / Assam)
- Required for obstetric/antenatal ultrasound procedures under the *PCPNDT Act, 1994 & Rules, 1996* (as amended 2014).
- **Retention:** Minimum **2 years** (or until final disposal of legal proceedings, whichever is later), plus **authenticated printouts** (Rule 9(7)).
- **Monthly Filing (Assam):** Submit monthly procedure register to the District Appropriate Authority (Director of Health Services, FW, Assam) on or before the **5th day of the following month**.
- **Performing Doctor Eligibility:** Radiologist, Gynaecologist, or MBBS doctor with certified 6-month (300-hour) competency training listed on the center's Form A/B.
- **Zero Foetal-Sex Fields:** Never include any foetal-sex column, template field, or free-text tag anywhere in the database or UI.

### Schema & Hard-Gate Contract
```ts
pcpndtFormF: defineTable({
  orderId: v.id("orders"),
  patientId: v.id("patients"),
  businessDate: v.string(), // IST YYYY-MM-DD
  clinicRegNo: v.string(),
  patientName: v.string(),
  patientAgeYears: v.number(),
  livingChildrenCount: v.number(),
  guardianName: v.string(), // Husband / Father / Mother name
  fullPostalAddress: v.string(),
  mobile: v.string(),
  referralType: v.union(v.literal("external_slip"), v.literal("self_referral_note")),
  referredByDoctor: v.string(),
  referralClinicalIndication: v.string(),
  lmpDate: v.optional(v.string()), // YYYY-MM-DD
  gestationalWeeks: v.optional(v.number()),
  medicalIndicationCode: v.string(), // From prescribed PCPNDT list
  procedureName: v.string(),
  procedureDate: v.string(), // IST YYYY-MM-DD
  performingDoctorUserId: v.id("users"),
  performingDoctorName: v.string(),
  performingDoctorRegNo: v.string(),
  patientDeclarationSignedAt: v.number(),
  doctorDeclarationSignedAt: v.number(),
  legalHold: v.boolean(), // Blocks archival purge past 2-year window
  retainUntilDate: v.string(), // procedureDate + 2 years
  createdAt: v.number(),
  updatedAt: v.number(),
})
  .index("by_orderId", ["orderId"])
  .index("by_businessDate", ["businessDate", "createdAt"]);
```

- **Hard Sign-Off Gate:** If an order's service has `requiresPcpndtFormF: true`, `reports.signOff` **must reject** with `FORM_F_REQUIRED` unless a completed `pcpndtFormF` row exists for that `orderId` with both `patientDeclarationSignedAt` and `doctorDeclarationSignedAt` set.
- **No-Delete Lock:** Never expose a delete mutation for `pcpndtFormF`.
- **Monthly 5th-Day Export:** Admin > Compliance exports the previous month's Form F register reconciled against ultrasound bills.

---

## 2. Public QR Verification (`/verify/:token`) & WhatsApp Dispatch

### Token Security Model (`reportVerifyTokens`)
```ts
reportVerifyTokens: defineTable({
  orderId: v.id("orders"),
  reportVersionId: v.id("reportVersions"),
  tokenHash: v.string(), // SHA-256 hex of 128-256 bit random base64url token
  status: v.union(v.literal("active"), v.literal("superseded"), v.literal("revoked")),
  expiresAt: v.number(),
  createdAt: v.number(),
})
  .index("by_tokenHash", ["tokenHash"])
  .index("by_orderId", ["orderId", "createdAt"]);
```

- **Never** put sequential IDs, UHIDs, or Convex `_id` in public QR URLs.
- Public query `reports.verifyPublic({ token })` hashes `token` → point-lookup via `by_tokenHash` → returns **minimal masked PII**:
  - Masked name (`R*** B***`), `Age/Sex`, `Lab No`, test name, report status (`VERIFIED` / `AMENDED — SUPERSEDED`), signed IST timestamp, signing doctor name & registration number, and version number.
  - When a report is amended (`v2`), mark `v1`'s token `superseded` and show a clear banner pointing to the amended version so patients never rely on a stale PDF.

### WhatsApp Delivery (Two-Stage Rollout)
- **Stage 1 (₹0/msg, zero approval):** On signed reports, offer a 1-click `Share via WhatsApp` (`wa.me/91<mobile>?text=...`) button that pre-fills a polite message containing the `/verify/:token` link (no raw PDF attached manually on staff phones).
- **Stage 2 (Automated Meta Cloud API, ~₹0.136/msg incl. 18% GST as of Oct 2026):**
  - Category: **Utility** (`₹0.115` + 18% GST; strictly zero promotional text or health-package CTAs so Meta does not recategorize as Marketing at `₹0.8631`).
  - Collect explicit WhatsApp opt-in checkbox during patient registration (DPDP Act requirement).
  - Example Utility Template (`report_ready_v1`, English):
    > `Hello {{1}}, your diagnostic report for {{2}} (Lab No: {{3}}) is ready. View and verify securely here: {{4}}`
  - Trigger automatically via Convex scheduled action after `reports.signOff` (and on `reports.amendSignedReport` using `report_amended_v1`).

---

## 3. `50 × 25 mm` Sample Tube Barcode Stickers (203 DPI)

- **Physical Canvas:** `50 mm × 25 mm` direct-thermal vacutainer label = **`400 × 200 dots`** at 203 DPI (8 dots/mm).
- **Container Grouping:** Group `pending_sample` orders on the same `labNo` by `sampleType` (`EDTA Blood`, `Serum (SST)`, `Fluoride Plasma`, `Urine`) so reception/lab prints **1 sticker per tube**, not 1 per test.
- **Label Layout (pure `#000000`, `jsbarcode` CODE128-only SVG, ~6.3 KB gzip):**
  1. Top line (`8pt bold`): `Rajesh Bora  42Y/M`
  2. Barcode (`CODE128`, `10mm` height, crisp bars): `LAB-20261224-001`
  3. Bottom line (`7.5pt tabular-nums`): `LAB-20261224-001 · EDTA · CBC, ESR`
- **Hardware Verification:** Test 1 physical sticker from Windows Chrome on the clinic's actual 203 DPI printer (Zebra / TSC / Godex). If Chrome DPI scaling blurs thin bars, add an optional workstation adapter for raw **ZPL / TSPL** via `PrintBridge` or `QZ Tray`.

---

## 4. DPDP Act Readiness Checklist (Full Enforcement: May 13, 2027)

- **No small-clinic exemption** under India's DPDP Act, 2023 & Rules, 2025.
- **Granular Consent:** Separate opt-in flags on `patients` for `consentClinical` (required) vs `consentWhatsappReports` (optional) vs `consentPromotions` (optional, default `false`).
- **Minors (`< 18 years`):** Require guardian name/relation when `ageYears < 18`.
- **Security & Retention:** Retain `auditLogs` for **>= 1 year** (Rule 6(1)(e)), enforce RBAC + immediate session revocation (already built in Step 1), never share reports in personal staff WhatsApp groups, and keep a 72-hour breach-notification SOP ready.
