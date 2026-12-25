# OPD Desk — Hospital Demo Playbook & Confirmation Checklist

> **Purpose:** 10-minute live walkthrough script for demonstrating **OPD Desk** to the hospital owner, receptionists, lab technicians, and doctors (comparing directly against their current **Rely Healthcare Technologies ERP**), plus the exact confirmation checklist for deferred Phase 2 items.
> **Reminder:** Fake data only. Never enter real patient records during the prototype demo.

---

## 1. 10-Minute Live Demo Script

### Scene 1: Front Desk — Shared Family Mobile & `<20s` Billing (`reception` login)
1. Sign in as `reception` — point out there is **no public signup** and only Front Desk is visible.
2. Search `9864099001` → show **Arun Sharma** and **Meera Sharma** sharing one mobile number cleanly without duplicate chaos.
3. Click **New patient** → show only **4 required fields** (`Name`, `Mobile`, `Gender`, `Age` — supports `34`, `0D`, `18M`, `1Y 6M`) with `ASSAM / GENERAL / SELF` pre-filled and optional fields tucked under `More details`.
4. Open a patient → point out the pinned **Patient Strip** (`Name · Age/Sex · UHID · Due ₹X.XX` in amber) and split billing desk:
   - Type `cbc` → `Enter`, `lft` → `Enter`, `usg` → `Enter` (or click **Most used** tiles / **Packages**).
   - Click **+ Discount** → show mandatory **Approver** field (prevents silent counter leakage).
   - Set **Received** lower than Total → show instant amber **Due** calculation (or **Split** across Cash/UPI/Card/Bank).
   - Show **Hide discount on receipt** and **Save & print** (`Ctrl+Enter`).

### Scene 2: Single Unified Worklist (`lab` login)
1. Sign in as `lab` — point out Front Desk and Admin are hidden.
2. Open **Worklist** — highlight that Rely's separate `Lab Orders` and `Lab Completed Reports` browser tabs are now **one live list** filtered by Date, Department, and Status (`All`, `Collect`, `In lab`, `Done`), plus automatic prior-day open backlog alert.
3. Click **Collect (N)** (or **Mark taken** inside the report) → instant status update + timestamp.
4. Open the case → exact-match template (`CBC`, `RBS`, `Histopathology`, etc.) auto-loads, enter sample values (or attach a PDF/photo), click **Save draft**.
5. Point out that **Sign off is locked** for `lab` (doctor only).

### Scene 3: Doctor Sign-Off & Safe Amendment (`doctor` login)
1. Sign in as `doctor` → filter Worklist to **In lab** / **Drafts ready**.
2. Open the report, review values, click **Sign off** → report locks as `v1` and is ready for clean A4 print (`Digital` vs `Pre-printed` letterhead toggle).
3. Click **Amend** → show mandatory reason prompt; `v1` stays permanently intact in **History** while `v2` prints clearly as `Amended Report (v2)`.

### Scene 4: Admin Oversight & Security (`admin` login)
1. Sign in as `admin` → show **Staff** (instant deactivation + session revocation), **Services** (edit rates/templates without code changes), **Daily Collection** (Cash/UPI/Card totals, discounts, dues), and **Audit Log**.
2. Open Result Entry as `admin` → prove that **even Admin cannot sign off clinical reports** (enforced on the server for legal compliance).

---

## 2. Hospital Sign-Off Checklist (Confirm Before Phase 2)

Capture crisp **Yes / No** answers from the hospital owner and lead pathologist during the demo:

| # | Deferred Item | Question to Confirm | If YES → Build Scope |
| :---: | :--- | :--- | :--- |
| 1 | **Structured H/L abnormal flags** | Prototype currently previews rule-based `H`/`L` flags on numeric table rows (not sex-defaulted for `O`). Do you want typed analyte rows with age/sex/pregnancy intervals and critical `HH`/`LL` callout logs for production? | Add typed analyte schema + age/sex intervals + critical callout log (NABL ISO 15189:2022) |
| 2 | **PCPNDT Form F (Ultrasound)** | Do you perform obstetric/antenatal ultrasounds on-site that require Form F + 5th-of-month District Appropriate Authority filing? | Add mandatory Form F hard-gate blocking USG sign-off until Form F + referral + declarations are saved |
| 3 | **Pre-printed A4 letterhead** | Do you print lab reports on pre-printed stationery pads or blank A4 paper? *(Measure top/bottom blank mm!)* | Configure per-workstation `@media print` top/bottom mm offsets |
| 4 | **Thermal receipts & barcode stickers** | Which printers are at reception & sample desk (`80mm` / `58mm` / `A5` / `50×25mm` Zebra or TSC label printer)? | Test `jsbarcode` SVG at 203 DPI; add optional ZPL/ESC-POS bridge if needed |
| 5 | **WhatsApp report delivery** | Do you want manual `wa.me` links (₹0/msg) first, or automated Meta Cloud API Utility messages (~₹0.136/msg incl. GST) with `/verify/:token` QR links? | Phase 1: QR `/verify/:token` + `wa.me`; Phase 2: Meta Cloud API webhook |
| 6 | **Doctor OPD notes & Rx** | Are OPD consultations billing-only for now, or do doctors want digital prescriptions? | Keep billing-only unless explicitly requested |
| 7 | **Rely data migration** | Do you want a clean start on a cutover date, or a CSV import of active service rates + patient UHIDs from Rely? | Build one-time CSV importer for services/patients |
| 8 | **ABDM / ABHA** | Do you plan to claim NHA DHIS incentives (₹10/record above 100/mo on KYC-verified ABHA) or stay non-ABDM initially? | Optional Phase 2 M1/M2 HIP integration |
