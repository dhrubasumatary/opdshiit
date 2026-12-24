# OPD Desk — Redesign Blueprint (2026)

> **Purpose:** Complete product, UX, compliance, and technical architecture blueprint for replacing the legacy **Rely Healthcare Technologies ERP** with a fast, offline-resilient, 4-screen outpatient and diagnostics web application in Assam, India.
> **Date:** December 24, 2026 | **Currency:** INR | **Baseline Stack:** Vite 6, React 19, TypeScript 5.8 (strict), Tailwind CSS v4, Radix/shadcn/ui, React Router 7, Convex (`^1.52.0`), Convex Auth v2 (`@convex-dev/auth@2.1.0`), Vitest 4 + `convex-test`.

---

## Executive Verdict

Do **not** build a bloated all-in-one ERP clone. Legacy Rely slows down hospital staff by scattering daily work across separate pages and browser tabs (`Registration`, `Edit Info`, `Create OPD Bill`, `Lab Orders`, `Lab Completed Reports`, `View/Edit` in new tabs, plus a manual WhatsApp Business tab).

The winning design is a **4-screen, keyboard-first web app** combining:
1. **Unified `<20s` Front Desk** (registration, shared-phone family switcher, editing, and billing in one view).
2. **One Live Reactive Worklist** (replacing separate Pending/Completed browser tabs).
3. **Hybrid Clinical Result Entry** (spreadsheet-fast typed numeric grids for blood tests + Tiptap v3 macro-driven rich text for histopathology/ultrasound with live A4 preview).
4. **Hard Compliance & Anti-Leakage Guardrails** (doctor-only report sign-off, immutable audit logs, no-bill-no-report gating, and zero-friction Chrome printing).

---

## 1. Competitor Landscape (India, 2026)

| Platform & Segment | Workflow & Lab / Radiology Coverage | Public INR Pricing / Model | Standout Modern UX Features | Documented Practitioner Complaints / Failure Modes |
| :--- | :--- | :--- | :--- | :--- |
| **CrelioHealth** *(formerly LiveHealth)* — Diagnostic labs, radiology centers & multi-branch chains | Cloud LIS + RIS/PACS; clinical pathology, microbiology, **histopathology** (Boolean search), and **PACS** (CT/MRI/X-ray/USG) | India aggregators: ₹5,999–₹24,999/mo per centre ([Codingclave](https://codingclave.com/guides/best-pathology-lab-software-india-2026)); US list $600–$4,900/mo + onboarding ([LIS Pricing](https://creliohealth.com/lab-software/lis-pricing/)), PACS from $50/mo ([PACS Pricing](https://creliohealth.com/radiology/pacs/pacs-system-pricing/)); analyzer interfacing extra | QR patient registration, WhatsApp/SMS/email dispatch, TAT analytics, auto-approval, **AiReq**, **Revenue Guard**, **Smart Reports**, barcode tracking | Heavy internet dependence with requests for offline mode; occasional UI glitches & learning curve; slow report generation on some reports; high cost for small standalone centers ([SoftwareSuggest](https://www.softwaresuggest.com/live-health), [Software Finder](https://softwarefinder.com/emr-software/livehealth/reviews)) |
| **MocDoc** *(HMS + LIMS + Pharmacy)* — Clinics, labs, nursing homes & hospitals | Modular cloud HMS/LIMS/Pharmacy; bidirectional analyzer interfacing, batchsheets, delta checks, abnormal/critical detection, digital sign (*DICOM/histopath depth not publicly itemized*) | Quote-only / not disclosed (annual, scaled by locations, users, test volumes & analyzer interfaces) ([MocDoc Pricing](https://mocdoc.com/blog/mocdoc-vs-scispot-lims-comparison)) | Barcode accessioning, discount-authorization module, incentive/commission tracking, QR self-registration, bulk WhatsApp/SMS, **MocDoc SenZ AI** | Server downtime, slow sync times, mobile app viewport issues, limited workflow customization, occasional delayed support, Tally integration gaps ([Capterra Reviews](https://www.capterra.com/p/161290/MocDoc-HMS/reviews/)) |
| **Labsmart** — Small-to-mid pathology labs & Tier-2/3 diagnostic centers | Lightweight web billing + reporting; pathology (age/sex ranges), outsource tests, USG & Digital X-ray reporting templates (*no native DICOM viewer or analyzer interfacing listed*) | Pathology Basic ₹4,999/yr; Radiology ₹5,000–₹10,000/yr; Diagnostic Center ₹10,000–₹20,000/yr + GST (12,000 bills/yr cap) ([Labsmart Pricing](https://www.labsmartlis.com/pricing)) | **"No bill, no report"** gate, internal fraud tracking, **QR-coded bills & reports**, WhatsApp/SMS/email dispatch, **mobile doctor e-sign** ([WhatsApp/QR](https://www.labsmartlis.com/whatsapp-sms-email-lab-report)) | Missing lab instrument/analyzer integration and data import/export on listed specs; 12,000 bills/yr cap on public tiers; no OPD consultation/EMR module ([Capterra](https://www.capterra.com/p/179075/LabSmart/)) |
| **Clinicea** — Outpatient & specialty clinics | Cloud + Windows practice management; clean EMR, scheduling, e-Rx & billing; light Lab sign-off add-on (not a full LIMS/RIS/histopath) | USD only: Starter $59, Pro $69, Enterprise $89/practitioner/mo; Lab +$19/tech/mo; Portal $89/clinic/mo ([Clinicea Pricing](https://clinicea.com/pricing)) | Custom paper-form digitization, clean UI, loyalty/membership programs, API extensions | Lacks native automated WhatsApp scheduling; incomplete duplicate patient merging; cannot convert Rx directly to inventory bill; basic accounting ([Capterra Reviews](https://www.capterra.com/p/131430/Clinicea/reviews/)) |
| **Eka Care** *(Eka Doc / Clinic Pro + EkaScribe)* — Solo & multi-doctor OPDs | OPD-first EMR, walk-in queue, ABDM digital Rx pad & billing (*no standalone LIMS/PACS listed*) | Eka Doc Plus ₹16,999–₹19,999/yr; Pro ₹18,749–₹24,999/yr; Clinic Pro ₹1,00,000–₹1,25,000/yr + 18% GST; WhatsApp ₹1/msg ([Eka Pricing](https://www.eka.care/practice-management/plan-pricing)) | **EkaScribe** AI medical scribe (Indian English + 10+ Indian languages incl. Bengali, FHIR output), WhatsApp Rx, ABDM/DHIS support ([EkaScribe Docs](https://developer.eka.care/docs/scribe/overview)) | ₹1/msg WhatsApp credit is ~8.7× Meta's raw ₹0.115 utility rate ([Codingclave](https://codingclave.com/guides/best-pathology-lab-software-india-2026)); limited independent G2/Capterra review volume |
| **HealthPlix** *(EMR + IPD + H.A.L.O.)* — Clinics & hospitals | Fast "30-second Rx" OPD EMR + mobile **SPOT** + separate IPD module (*no standalone LIMS/histopath*) | Conflicting: own blog lists EMR as free ([HealthPlix Blog](https://www.healthplix.com/projects/best-emr-software-in-india)); directories list contact vendor | **H.A.L.O.** AI voice transcription & summaries, Rx printing in 14 regional languages, revenue-leakage flags ([HealthPlix HMS](https://www.healthplix.com/healthplix-hospital-management-software)) | Reviewers cite ads shown even after paying fees, frequent breakdowns, poor customer support, weak IPD/pharmacy depth ([G2](https://www.g2.com/products/healthplix/reviews), [SoftwareSuggest](https://www.softwaresuggest.com/healthplix)) |
| **Attune Technologies** *(Attune LIS)* — Mid-to-large & chain labs | Enterprise hub-and-spoke cloud/on-prem LIS; unidirectional & bidirectional analyzers, multi-worklists, reflex/rerun, auto-authorization | Quote-only on vendor site (Capterra/Software Advice list ₹750/user/mo reference) ([Capterra](https://www.capterra.com/p/145676/Attune-Lab-Information-System/)) | Cross-center doctor co-authorization, real-time reagent tracking, batch result acceptance, graphs & trend charts ([Attune Analytical](http://attunelive.com/attune-lab-information-system-analytical-system/)) | Built for enterprise multi-lab chains rather than lightweight single-site OPD front desks |

**Whitespace OPD Desk Wins:** None of the affordable Tier-2/3 tools combine (1) `<20s` unified walk-in OPD + billing with shared-phone family switching, (2) hybrid numeric blood-test grids + fast histopath/USG rich-text reporting with live A4 preview, and (3) true offline-resilient UX during Assam broadband/power drops.

---

## 2. Core UX Patterns (Replacing Rely's Bottlenecks)

1. **Single-Screen Omnibar Walk-In Billing (`<20s`):** Collapse Rely's `Registration`, `Edit Info`, and `Create OPD Bill` into one keyboard-driven split screen. Pre-fill `ASSAM / INDIA`, `GENERAL`, and `SELF` so tabbing flows directly: **Mobile → Patient → Fuzzy Service/Package Search (`cbc lft usg`) → Discount/Payment → Print**.
2. **Shared-Phone Family Profile Switcher:** Typing a 10-digit Indian mobile immediately pops an inline pill strip of linked family members (`Self`, `Spouse`, `Child`, with age/sex badges) plus a `+ New Member on Same Number` shortcut. Prevents duplicate accounts while keeping age/sex reference ranges accurate.
3. **Single Live Reactive Worklist Queue:** Replace Rely's split `PENDING` and `COMPLETED` browser tabs with one date-scoped Convex queue using clickable status chips (`Sample Pending`, `In Lab`, `Awaiting Sign-Off`, `Signed`, `Dispatched`), department/modality filters, and inline expansion for grouped tests on the same lab number.
4. **Hybrid Result Entry (Structured Grids + Macro Rich Text):**
   - **Blood Panels (CBC/LFT/Lipid/Thyroid):** Spreadsheet-style numeric grid (`Enter`/`↓` auto-tab, live `H`/`L`/`HH`/`LL` abnormal flags, delta checks, auto-calculated ratios).
   - **Histopathology & Ultrasound:** Rich text editor with `/` or `.` template macros (e.g., `.normal_usg_abd`, `.chronic_cholecystitis`).
5. **Keyboard-First Operation:** Global `Cmd/Ctrl+K` command palette + desk hotkeys (`F2` new walk-in, `F4` quick bill, `F8` collect sample, `Ctrl+Enter` save & print) + batch acceptance for normal values.
6. **Optimistic Sample Collection & Auto-Barcodes:** One click flips sample status via Convex optimistic update and prints `50×25mm` tube barcode stickers without waiting on server round-trips.
7. **Split-Pane Live A4 Preview & Print Toggles:** Live A4 preview beside the editor prevents orphan signatures and broken pagination. Include one-click toggles for `Full`, `No Discount` (`PRINT NO DISC`), `Package Print`, and **saved per-workstation Pre-Printed Letterhead mm offsets**.
8. **QR Verification & Automated Report Dispatch:** Print a QR code (`/verify/:token`) on bills and reports so patients self-download duplicates without calling reception. When moving beyond manual `wa.me`, trigger Meta Cloud API Utility messages automatically on doctor sign-off — sending the tokenized link so amendments supersede old links instead of leaving stale PDFs in chat.

### Real-World Tier-2/3 Clinic Failure Modes Addressed
- **Flaky internet & monsoon power cuts:** Dual-layer draft auto-save (`localStorage`/`IndexedDB` + Convex sync) and idempotent mutations prevent lost drafts or double-billed receipts.
- **Pre-printed letterhead misalignment:** Per-workstation printer profiles storing top/bottom/left/right mm offsets and header/footer visibility toggles.
- **Discount fraud & unbilled reports:** Enforce **"No Bill, No Report"**, mandatory discount category + named approver logging, and immutable `auditLogs` on all waivers, cancellations, and reprints.
- **Doctors rejecting slow sign-off UIs:** Mobile-responsive abnormal-first sign-off queue with zero unnecessary confirmation clicks.
- **Duplicate report calls & wrong-patient WhatsApp sends:** Self-service QR verification links + automated API dispatch replace manual WhatsApp Web file dragging.

---

## 3. Indian & Assam Compliance, Print & Messaging Rules (2026)

### A. Legal Sign-Off & NABL ISO 15189:2022
- **Doctor-Only Sign-Off (Validates Current Prototype Rule):** Under the Supreme Court ruling (*SLP No. 28529/2010*, Dec 2017), MCI Speaking Order (3 Apr 2019), and Clinical Establishments Amendment Rules 2018 (`G.S.R. 468(E)`), only registered medical practitioners with the relevant PG specialization may legally sign/countersign medical diagnostic reports. DMLT lab techs cannot sign final medical reports, and non-medical admins must remain hard-blocked ([Parliament Annex PDF](https://sansad.in/getFile/annex/254/AS22.pdf?source=pqars), [CE Rules PDF](https://thc.nic.in/Central%20Governmental%20Rules/Clinical%20Establishment%20(Central%20Government)%20Rules,%202012.pdf)).
- **Assam Clinic Registration:** Governed by the *Clinical Establishments Act, 2010* and *Assam Clinical Establishment Rules, 2016* (Diagnostic with Imaging fees: ₹1,000 provisional / ₹5,000 permanent urban; ₹3,000 / ₹10,000 metro; labs inside an OPD/IPD establishment do not need separate registration) ([Assam CE Guide](https://www.scribd.com/document/857962276/General-information-for-Registration-under-Clinical-Establishment-0)).
- **NABL / ISO 15189:2022 (3-year transition ended Dec 2025):** Reports must include UHID, full name, age/sex, referring doctor, sample/accession ID, **sample collection + receipt + authorization timestamps**, test method, units, age/sex-stratified biological reference intervals, critical/panic value callout logs (caller, recipient, timestamp, read-back), append-only amendment history (never silent overwrites), ALCOA+ audit trails, and authorized signatory name, qualification, and registration number ([Innoryx](https://innoryx.com/blog/iso-15189-2022-checklist-for-medical-labs), [FreshLIMS](https://freshlims.com/blog/iso-15189-2022-checklist-small-labs)).

### B. PCPNDT Act Compliance (Ultrasound / Radiology)
- **Registration & Eligibility:** Form A/B registration required before machine operation (₹25,000 standalone / ₹35,000 combined hospital; valid 5 years; renew 30 days prior at 50% fee). Performing doctors must be listed on Form A/B (Radiologist, Gynaecologist, or MBBS with 6-month / 300-hour certified training under 2014 Rules) ([H&FW Assam — PC & PNDT](https://hfw.assam.gov.in/information-and-services/pc-pndt%E2%80%8B), [Six Months Training Rules 2014](https://www.legitquest.com/act/pre-conception-and-pre-natal-diagnostic-techniques-prohibition-of-sex-selection-six-months-training-rules-2014/9CA7)).
- **Mandatory Form F & Retention:** Must capture Sections A + B/C (patient details, living children, LMP/weeks, referral slip or doctor self-referral note with clinical indications, medical indication, procedure/result, **patient signed declaration** + **doctor non-disclosure declaration**) ([Form F PDF](https://nhmmeghalaya.nic.in/programmes/pcpndt/form-f.pdf)). Retain for **minimum 2 years** (or until final disposal of legal proceedings), preserve **authenticated printouts** (Rule 9(7)), and file monthly reports to the District Appropriate Authority (DHS FW Assam) by the **5th of the following month** ([H&FW Assam](https://hfw.assam.gov.in/information-and-services/pc-pndt%E2%80%8B), [Kōami](https://koami.in/blog/medical-records-retention-period-india)).
- **Penalties & Hard Software Gate:** Cognizable, non-bailable, non-compoundable offences (Sec 23: 3–5 years imprisonment, ₹10K–₹50K+ fines, machine sealing, medical council suspension upon *framing of charges*) ([MedicoLegal Services](https://www.medicolegalservices.in/pcpndt-act-india-form-f-registration-penalties/)). **ERP rule:** hard-block obstetric/USG sign-off until Form F + referral + both declarations are saved, enforce a 2-year no-delete + legal-hold lock, and include **zero foetal-sex fields** anywhere in the schema.

### C. ABDM & DPDP Act (Late 2026)
- **ABDM / ABHA:** **Not legally mandated** for private diagnostic clinics in Assam as of Dec 2026 (HFR/HPR registration is ₹0; ABHA is voluntary for patients) ([VaidyaOne](https://www.vaidyaone.com/guide-is-abdm-mandatory)). However, ABDM v3 M2 (HIP) diagnostic labs qualify for **DHIS incentives of ₹10/record** above 100 records/month on KYC-verified ABHA (NHA Corrigendum 8, Oct 2026–Mar 2027) ([NHA Corrigendum 8 PDF](https://abdm.gov.in/strapicms/uploads/Corrigendum_8_dfd6ac3544.pdf)).
- **DPDP Act, 2023 & Rules, 2025:** Consent Manager framework took effect **13 Nov 2026**; **all main obligations take effect 13 May 2027** with **no small-clinic exemption** ([DPDPA FAQ](https://www.dpdpa.com/dpdpa-faq.html)). Practical ERP requirements: granular consent (clinical care vs WhatsApp delivery vs promos), verifiable guardian consent for minors (`<18`), RBAC + encryption (ban personal staff WhatsApp groups for reports), **72-hour** breach notification (up to ₹200 cr penalty; ₹250 cr for security lapses), minimum **1-year** security/access log retention, and DPAs with cloud/messaging processors.

### D. WhatsApp Cloud API & Print Hardware Specs
- **Meta WhatsApp Business Cloud API (India INR, effective 1 Oct 2026, excl. 18% GST):**
  - **Utility** (report link, receipt, reminder): **₹0.115/msg** (~₹0.136 incl. GST) — charged even inside open 24h customer windows since Oct 2026 ([WAPI.to](https://wapi.to/blog/whatsapp-business-api-pricing/), [Meta Docs](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)).
  - **Authentication** (OTPs): **₹0.115/msg** (~₹0.136 incl. GST).
  - **Marketing** (health packages/promos): **₹0.8631/msg** (~₹1.02 incl. GST) — keep Utility templates strictly free of promotional copy.
  - **Service replies:** First **1,000/month free**, then **₹0.115/msg**.
  - *Best pattern:* Send a tokenized `/verify/:token` link via Utility template rather than raw PDF attachments to prevent stale pre-amendment copies and reduce accidental exposure on shared family phones.
- **Standard Indian Clinic Print Sizes:**
  - **Thermal POS Receipts:** `80mm` roll (`72mm` printable, 203 DPI, auto-cut) for standard OPD bills; `58mm` (`48mm` printable) for compact tokens.
  - **Bills & Reports:** `A5` (`148×210mm`) or `A4` (`210×297mm`) with 3 modes: Digital Header A4, Pre-Printed Letterhead A4 (configurable mm offsets), and Watermarked Digital PDF.
  - **Sample Tube Barcode Stickers:** **`50×25mm` direct-thermal at 203 DPI (`400×200 dots`)**, Code128.

---

## 4. Recommended Technical Architecture (React 19 + Convex)

### A. Clinical Report Editor Comparison

| Option | React 19 Support | Slash Macros & Tables | Bundle (gzip) & Serialization | Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| **Tiptap v3** (`@tiptap/core`, `@tiptap/react`, `@tiptap/extension-table`, `@tiptap/suggestion`, `@tiptap/static-renderer`) | **Full** (`3.x` + peer `@floating-ui/dom@^1.6.0`) | Mature `@tiptap/suggestion` + `TableKit`; build lean shadcn toolbar | ~150 KB; canonical ProseMirror JSON + `@tiptap/static-renderer` (renders signed reports & `/verify/:token` with zero editor JS) | **Recommended** for histopath/USG narratives ([Tiptap 3.0](https://tiptap.dev/blog/release-notes/tiptap-3-0-is-stable)) |
| **Lexical** | Full (`0.26+`) | No built-in slash kit; heavy custom table work | ~90 KB core | Skip — requires 4–6 weeks of custom React engineering ([Eddyter](https://eddyter.com/blogs/best-rich-text-editor-for-react-2026)) |
| **Plate** (`49.x`) | Version-sensitive (must lock all `@platejs/*` minors `>=49.2.9`) | Turnkey shadcn `SlashKit` | ~70 KB core + kits | Skip — higher React 19 peer/upgrade friction ([Plate #4557](https://github.com/udecode/plate/issues/4557)) |

*Hybrid Storage Rule:* Store blood test parameters (CBC/LFT/etc.) as **typed Convex arrays** (`parameterId`, `value`, `unit`, `refLow`, `refHigh`, `critLow`, `critHigh`, `flag`), **never** inside Tiptap HTML. Store Tiptap `contentJson` + immutable `contentHtml` snapshot on sign-off for narrative reports.

### B. Printing, PDF & Barcode Stack

| Tier | Technology | Key Gotchas |
| :--- | :--- | :--- |
| **Day 1 Zero-Setup** | Browser `@media print` CSS + `jsbarcode` (`CODE128`-only SVG, ~6.3 KB gzip) + `qrcode` | Never put `page-break-after: always` inside a `<table>` if relying on repeating `<tfoot>` ([Chromium #415712687](https://issues.chromium.org/issues/415712687)). Override Chrome's `img { page-break-inside: avoid !important }` inside `<thead>` so letterhead logos repeat on page 2+. |
| **Downloadable / Archival PDF** | Client-side `pdfmake` via dynamic `import('pdfmake')` | Beats `@react-pdf/renderer` on multi-page lab tables ([r/reactjs](https://www.reddit.com/r/reactjs/comments/1mgxhr4/react_pdf_and_the_nightmare_of_adjusting_tables/)). Never load in entry chunk. Do **not** run Puppeteer/Chromium inside Convex (`"use node"` actions have a **5 MiB** arg limit vs 16 MiB default and no persistent Chromium) ([Convex Runtimes](https://docs.convex.dev/functions/runtimes)). |
| **Optional Pro Hardware Mode** | `qz-tray` or `PrintBridge` workstation adapter | Enables silent zero-dialog raw ESC/POS receipts and crisp 203 DPI ZPL stickers. Keep optional: QZ Tray needs cert signing ($749 commercial or self-CA) and fails on Windows usernames with `!` ([QZ FAQ](https://qz.io/docs/faq)). |

### C. Fast-Input & Resilient Convex Patterns
- **Command Palette:** Install `cmdk@^1.0.4` (earlier `1.0.0` causes TypeScript build errors under React 19) ([shadcn #6601](https://github.com/shadcn-ui/ui/issues/6601)).
- **Indexed Reactive Queues:** Index orders by `["visitDate", "status"]` (IST `YYYY-MM-DD`) and use `.paginate(paginationOpts)` — never unbounded `.collect()`. Maintain denormalized `dailyCounters` documents for instant status pill counts.
- **Optimistic Updates:** Attach `.withOptimisticUpdate()` for sample collection and status flips. **Always return new array/object references** (never mutate `localStore` data in place) ([Convex Optimistic Updates](https://docs.convex.dev/client/react/optimistic-updates)).
- **Power-Cut & Retry Safety:**
  - Mirror unsaved form/report drafts to `localStorage`/`IndexedDB` (300ms debounce) with restore prompt on reload.
  - Pass a client-generated `idempotencyKey` (`crypto.randomUUID()`) indexed via `by_idempotency_key` on patient/bill creation so network retries under Convex OCC never create duplicate bills or burn sequence numbers.
  - Scope sequence counters per prefix/day (`counters` indexed by `["scope", "dateKey"]`) to avoid hot-document contention.
- **Conflict-Safe Report Sign-Off & Amendments:** Pass `expectedVersion` to `saveReportDraft` and `signReport`; reject mismatches cleanly. On sign-off, write an immutable `reportVersions` row (`v1`, `v2` amendment with reason, actor, and timestamp).
- **QR Verification Security (`/verify/:token`):** Generate 128–256 bit random base64url tokens, store SHA-256 hashes indexed by `by_token_hash`, support `expiresAt` and `revokedAt` (showing `SUPERSEDED` on amended reports), and expose minimal masked PII (e.g., `R*** S***`, age/sex, test name, status, signed timestamp, doctor reg no.).

---

## 5. Open Decisions & Hardware Verification Before Phase 2

1. **Hospital Scope Confirmation (`AGENTS.md` deferred list):** Confirm whether numeric reference ranges, PCPNDT Form F hard-gating, `50×25mm` barcode stickers, and Meta WhatsApp Cloud API move into the immediate build or stay Phase 2.
2. **Assam District PCPNDT Portal:** Confirm with the District Appropriate Authority (DHS FW Assam) whether online Form F submission is required in the clinic's district in addition to monthly 5th-day filing.
3. **Physical Label Test:** Test one `50×25mm` `jsbarcode` SVG print from Windows Chrome on the clinic's actual 203 DPI thermal label printer (Zebra/TSC/Godex) to confirm barcode scanability before deciding whether a ZPL/QZ Tray adapter is needed.
4. **Bundle Verification:** Check exact Vite 6 chunk size of dynamically imported `pdfmake` once added in Step 5.
