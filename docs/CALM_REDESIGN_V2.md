# OPD Desk — V2 Calm Visual & Workflow Redesign ("Mineral & Paper")

> **Design North Star:** An exhausted receptionist, lab tech, or doctor working hour 10 under 500-lux fluorescent hospital lights should feel *relief* looking at this screen — never glare, never box-inside-box clutter, never mode-bouncing fatigue.
> **Zero Backend Rewrite:** All Convex tables, queries, mutations, and tests remain untouched (except optional small P0 fixes if bundled). This spec transforms layout, color science, typography, and interaction flow purely in `src/`.

---

## 1. Visual Identity: "Mineral & Paper" Palette (WCAG AA/AAA + APCA Verified)

Kill the cold clinical blue-gray (`#F3F5F7` / `#DCE2E6` / `#0B5D6B`) that compounds fluorescent blue glare. Shift 3% warm into alabaster paper + soft charcoal ink + deep surgical slate-teal.

### Exact CSS Tokens (`src/index.css`)
| Role | Token | Hex | Contrast / Usage |
| :--- | :--- | :--- | :--- |
| App Canvas / Left Rail | `--bg-canvas` | `#F8F7F4` | Warm alabaster backdrop; replaces `#F3F5F7` |
| Primary Workspace Sheet | `--bg-surface` | `#FFFFFF` | Open full-bleed sheet; zero heavy card shadows |
| Subtle Well / Segmented Track / Table Header | `--bg-subtle` | `#F2F0EC` | Recessed filter bars, hover states `#F5F3EF` |
| A4 Print Preview Stage / Cotton Paper | `--bg-stage` / `--bg-paper` | `#ECEAE3` / `#FAF8F4` | On-screen preview only (`#FFFFFF` in `@media print`) |
| Primary Ink | `--ink-primary` | `#1C1917` | `16.3:1` on canvas (no harsh `21:1` `#000000` glare) |
| Secondary Ink (Labels, Headers, Meta) | `--ink-secondary` | `#57534E` | `7.12:1` AAA; crisp column headers & units |
| Muted Ink (Floor — never lighter!) | `--ink-muted` | `#6B655E` | `5.37:1` AA (never use `#78716C` or `#9CA3AF`) |
| Passive Hairline Divider | `--border-subtle` | `#E8E5DF` | `1px` row & pane dividers; omit vertical table gridlines |
| Active Control Border (Inputs/Selects) | `--border-control` | `#8F8980` | `3.47:1` WCAG 1.4.11 compliant input edges |
| Brand Accent (Deep Slate-Teal) | `--accent-primary` | `#1F5C58` | Hover `#164643`, soft wash `#EDF4F3`, `7.18:1` |
| Status: Normal / Paid / Signed | `--status-ok` | `#275A44` on `#ECF4F0` | Muted botanical green; pair with `6px` dot |
| Status: Info / Collected / In Progress | `--status-info` | `#1E4E68` on `#ECF3F7` | Deep steel-blue |
| Status: Pending / Due / Warning | `--status-warn` | `#7C4A03` on `#FAF3E6` | Earthy ochre (replaces garish amber/yellow) |
| Status: Critical / Cancelled / STAT | `--status-crit` | `#8E2420` on `#FAEDEC` | Muted oxblood; solid `#9E2A25` only for STAT/critical |

### Typography & OpenType Discipline
- **UI & Data:** `Inter` with `font-feature-settings: "calt" 1, "cv05" 1, "cv08" 1;` (disambiguates `1/I/l`).
- **IDs, Lab Nos, Barcodes, Keycaps:** `IBM Plex Mono` / `ui-monospace` with `font-variant-numeric: tabular-nums lining-nums slashed-zero; font-feature-settings: "tnum" 1, "lnum" 1, "zero" 1, "ss02" 1;`.
- **Rupee Display (`<RupeeDisplay>`):** Right-align all currency cells with `tabular-nums` + `en-IN` grouping (`₹1,24,500`). For primary Net Payable totals, render `₹` muted (`16px #57534E`) beside `28–30px font-medium tracking-[-0.02em] #1C1917`.
- **Icons:** `lucide-react` at `strokeWidth={1.6}`, `15–16px` inside nav/buttons.
- **No Badge Soup:** Replace loud rounded pastel pills on table rows with a tiny `6px` colored status dot + plain `#57534E` / `#1C1917` text.

---

## 2. Global App Shell: `232px` Warm Left Rail + Full-Bleed Workspace

Replace the centered `max-w-[960px]` island and flat top bar (`AppShell.tsx`) with a calm **inverted-L workspace** (`100vh`, zero dead gutters on `1366×768` and `1440×900`):

- **Left Rail (`232px` fixed on desktop, collapsible drawer on mobile, `#F8F7F4` bg, `border-r border-[#E8E5DF]`):**
  - **Top:** Monochrome geometric mark + `OPD Desk` (`15px font-semibold #1C1917`) + subtle IST date (`tabular-nums 12px #6B655E`).
  - **Quick Search Trigger:** Recessed `#F2F0EC` button (`Search…` + `⌘K` keycap) that focuses Front Desk patient search or Worklist search.
  - **Role-Scoped Nav:** Flat items (`Front desk`, `Worklist`, `Admin`) with `1.6px` icons; active item gets `#FFFFFF` surface + `1px solid #E8E5DF` + `2px` left `#1F5C58` indicator (or `#EDF4F3` wash).
  - **Bottom:** Compact staff card (monogram circle + `Dr. Vikram Sen` + muted role `Doctor` + quiet `Sign out` icon/link).
- **Main Workspace (`flex-1 bg-[#FFFFFF] overflow-y-auto`):**
  - Full width up to `max-w-[1440px]` with `px-8 py-6`.
  - **Kill egg-carton cards:** Sections sit directly on `#FFFFFF` separated by `1px solid #E8E5DF` hairlines and `py-6` whitespace instead of nested gray-on-white bordered boxes.
- **Tactile `<SegmentedControl>` Primitive (`src/components/ui/segmented-control.tsx`):**
  - Recessed `#F2F0EC` track (`p-0.5 rounded-[8px]`), crisp `#FFFFFF` active thumb (`shadow-[0_1px_2px_rgba(28,25,23,0.06)]`).
  - Use for 2–5 options instead of `<select>` dropdowns: **Payment Mode** (`Cash | UPI | Card | Bank | Split`), **Gender** (`M | F | Other`), **Worklist Buckets** (`Now | Waiting | Done`), and **Admin Tabs**.

---

## 3. Workflow Redesign by Screen

### Screen 1: Front Desk — 15-Second Split POS (`FrontDeskPage.tsx`)
Eliminate bouncing between separate Search, Patient, Recent Bills, and Billing views.
- **Split 2-Pane Layout (`calc(100% - 380px)` Left Workspace + `380px` Sticky Right Bill Ledger on `#FCFBFA`):**
  - **Top Sticky Patient Bar (`64px`):** Always-accessible omni patient search (`Mobile / Name / UHID`, auto-focused). Once a patient is selected, shows monogram + **Name** + `42Y · M · UHID · Mobile` + inline amber `Due ₹400` chip (clicking opens `CollectDueDialog` directly without expanding accordions) + `[Edit]` + `[Change]` + `[+ New patient]`.
  - **Left Catalog Area:**
    1. **Search test / package** input (`/` shortcut, matches everyday aliases like `"sugar"`, `"thyroid"`, `"cbc"`).
    2. **Most-Used Quick-Pick Grid (Top 6 pinned tests in a 3×2 grid, `56px` tactile tiles):** `CBC`, `RBS`, `LFT`, `KFT`, `THYROID`, `USG-ABD` — 1-click toggle (active tile shows `#EDF4F3` wash + `#1F5C58` border + checkmark).
    3. **Packages Row:** Horizontal tactile chips (`Fever Screening`, `Diabetes Care`, `Basic Checkup`, `Master Checkup`).
    4. **Recent Bills Strip (compact inline list below catalog, max 3 visible + `View all`):** Shows bill #, amount, status dot, and 1-click `Print` / `Collect due` / `Cancel` without giant accordions.
  - **Right Sticky Bill Ledger (`380px`, `border-l border-[#E8E5DF]`):**
    - Clean itemized lines with inline `- / qty / +` stepper and `×` remove.
    - **Progressive Disclosure:** Hide Discount (`%` / `₹` + Category + Approver), Home Collector, and Remarks behind quiet 1-line toggles (`+ Add discount`, `+ Note / home collection`) so the default desk stays whisper-clean.
    - **Payment Mode:** 1-click `<SegmentedControl>` (`Cash | UPI | Card | Split`) + Received input (`Full` quick button).
    - **Large Calm Total:** `Net payable` in `28px tabular-nums #1C1917` + live `Due` in muted ochre if partial.
    - **Primary CTA:** Single `#1F5C58` button `Create bill & print (Ctrl+↵)`. After saving, keep a crisp 1-click `Next patient` / `Print receipt` flow with zero dead ends.

### Screen 2: Worklist + Result Entry — Split Master-Detail Triage (`WorklistPage.tsx` + `ResultEntryPage.tsx`)
Stop forcing Lab Techs and Doctors to bounce back and forth between `/worklist` and `/result-entry` on every single test.
- **Unified Split Desk on `/worklist` (at `>= 1024px`):**
  - **Left Queue Pane (`360px`, `#F8F7F4` / `#FFFFFF`, `border-r border-[#E8E5DF]`):**
    - Top segmented buckets with live counts: **`Now`** (`sample_collected` + `draft_entered`), **`Waiting`** (`pending_sample`), **`Done`** (`signed_off` + `cancelled`).
    - Compact search box (`Lab No, UHID, name, test`) + clean date/department filter row.
    - Clean 2-line queue rows (`44–56px`, zero 7-column horizontal scroll): Line 1 = **Patient Name** + `Age/Sex` + status dot; Line 2 = `Service Name` + mono `Lab No` + inline `Collect` outline button if in `Waiting`.
    - Active row: `#EDF4F3` wash + `2px` left `#1F5C58` bar. Support `Alt+J` / `Alt+K` (or `J`/`K` outside inputs) to step through the queue.
  - **Right Live Editor / Sign-Off Pane (`flex-1`, `#FFFFFF`):**
    - Clicking any row in the left queue opens its Result Entry / Sign-Off workspace **right in the right pane** (keeping `/result-entry?orderId=...` working as a direct permalink too!).
    - Sticky patient context strip at top + sibling-test chips on same `Lab No` + auto-loaded matching template + `SimpleRichEditor` + calm sticky bottom action bar (`Save draft` · `Sign off & next (Ctrl+↵)` · `Print A4`).
    - When Doctor clicks `Sign off & next`, it signs off and smoothly advances to the next pending order in the left queue.

### Screen 3: Warm-Paper A4 Print Preview (`ReportPrintSheet.tsx` & `BillReceiptPrint.tsx`)
- Preview stage uses `#ECEAE3` desk background framing a `#FAF8F4` cotton-paper sheet (`1px solid #DDDAD0`, subtle layered elevation `0 12px 32px -12px rgba(28,25,23,0.12)`).
- `@media print` still renders pure `#FFFFFF` on paper via the existing `createPortal` architecture.
- Clean letterhead subtitle (`Diagnostic & Outpatient Report`) + real doctor credentials (`MD Pathology`, `Reg: AMC-2019-04821`).

### Screen 4: Editorial 45/55 Split Login (`LoginPage.tsx`)
- Replace the lonely floating card on flat gray with a `45/55` desktop split:
  - **Left (`#FFFFFF`):** Monochrome `OPD Desk` wordmark, calm `Sign in to OPD Desk`, `42px` inputs with `#8F8980` borders and `#1F5C58` focus rings, full-width `#1F5C58` primary button.
  - **Right (`#1F5C58` deep surgical slate-teal panel):** Subtle geometric hairline texture + quiet architectural typography ("Calm, fast outpatient & diagnostics desk — built for 10-hour shifts.") + clean non-interactive preview card of a sample token/report header.

### Screen 5: Admin (`AdminPage.tsx` & Tabs)
- Keep all 5 tabs (`Staff`, `Services`, `Templates`, `Daily collection`, `Audit log`), upgrade to `#F8F7F4` / `#FFFFFF` Mineral & Paper tokens, `<SegmentedControl>` filters, right-aligned `tabular-nums` currency columns, `6px` status dots instead of badge soup, and zero horizontal overflow.

---

## 4. Micro-Polish Rules
- **Motion:** `120–150ms cubic-bezier(0.2, 0, 0, 1)` on color/opacity/transform only. Zero bounce, zero pulsing dots.
- **Focus Rings:** `0 0 0 2px #F8F7F4, 0 0 0 4px #1F5C58`.
- **Bottom Contextual Hint Bar (`32px`, `#F8F7F4`, `border-t border-[#E8E5DF]`):** Quiet mono keycaps showing only the 3–4 shortcuts active on the current screen.
