# OPD Desk — Design System (V5: Clinical Liquid Glass)

Calm, high-contrast outpatient & diagnostic workspace built on shadcn/ui, Tailwind CSS v4 tokens, `Inter` + `IBM Plex Mono`, Framer Motion (`motion/react`), and light-mode optical **Liquid Glass** strictly separated by layer.

---

## 1. Layer Separation (Optical Glass Rule)

Never stack glass on glass. Keep content surfaces opaque for all-day clinical legibility:

- **L0 — Ambient Canvas (`.opd-ambient-canvas`):** Cool porcelain base (`#f2f5f7`) with subtle emerald, cyan, and warm-stone caustic washes behind floating chrome and `/login`.
- **L1 — Solid Paper Workspace (`bg-card` / `#ffffff`):** Full-bleed desktop sheet (`lg:rounded-xl lg:shadow-glass-sheet`), tables, forms, patient rows, bill lines, and result grids stay 100% opaque.
- **L2 — Embedded Frosted Chrome:** Detached desktop left rail (`.opd-glass-rail`), mobile top bar & sticky `PatientStrip` (`.opd-glass-strip`), bottom action docks (`.opd-glass-dock`), floating review/save pills (`.opd-glass-pill`), and active sliding thumbs (`.opd-glass-thumb` over `bg-glass-track`).
- **L3 — Floating Glass Overlays:** `Dialog`, `AlertDialog`, `Sheet`, `Popover`, `DropdownMenu`, `Select`, `Command`, Sonner toasts, and the `/login` hero card (`.opd-glass-overlay` / `.opd-glass-popover` / `.opd-glass-login` with `.opd-glass-sheen`), backed by `.opd-scrim`. Inner wrappers (such as `Command` and `AppShell` rail body) stay `bg-transparent` so backdrop refraction is never masked.
- **Fallbacks:** `@supports not (backdrop-filter)`, `@media (prefers-reduced-transparency: reduce)`, and `@media (prefers-contrast: more)` gracefully switch glass chrome to crisp opaque surfaces. `@media print` hides all portals/chrome and prints pure `#ffffff`.

---

## 2. Visual Tokens & Strict Geometry

- **Accent:** Single clinical emerald-teal (`#0f766e`) for primary actions and active navigation.
- **Semantics:** Amber (`#b45309` / `#fffbeb`) strictly for unpaid dues, unsaved edits, pending samples, and offline alerts (never healthy staff roles). Red (`#b91c1c` / `#fef2f2`) strictly for errors, abnormal H/L flags, inactive accounts, and destructive actions. Green (`#047857` / `#ecfdf5`) strictly for paid/signed completion.
- **Enforcement:** Zero raw hex colors, arbitrary pixel classes, or raw `<button>/<input>/<textarea>/<select>/<table>` outside `src/components/ui/` (`npm run lint:ui`).
- **Control heights:** `h-9` (36px) default; `h-7` (28px) compact inline actions (`size="sm"` / `"icon-sm"`).
- **Concentric radii:** `outerR = innerR + padding` across `rounded-sm` (6px), `rounded-md` (8px), `rounded-lg` (12px), `rounded-xl` (16px), and `rounded-2xl` (20px). For example, the rail uses `rounded-xl` with `p-2` and `rounded-md` active thumbs.
- **Icons:** `lucide-react` at a unified `stroke-width: 1.75` enforced globally in `src/index.css`.

---

## 3. Typography

- **UI sans:** `Inter` with `tabular-nums lining-nums` on money, ages, phone numbers, dates, and counts.
- **Identifiers:** `IBM Plex Mono` (`.opd-mono`) for UHIDs, Bill Nos, Lab Nos, service codes, and template codes.
- **Scale:** `20px` page title (`PageHeader`), `text-3xl` single hero total (`Collected` KPI / Bill checkout total), `16px` patient name (`PatientStrip`), `14px` body/controls/tables, `12px` labels/headers/chips.

---

## 4. Global Shell & Responsive Breakpoints

- **Detached left rail (`AppShell.tsx`):** Floating `opd-glass-rail rounded-xl` on desktop (`>= 1024px`), collapsible (`208px` ↔ `56px` icon rail with tooltips), auto-compact at `1024–1279px` on `/worklist`. Mobile (`< 1024px`) uses a frosted `.opd-glass-strip` header and slide-out glass `Sheet`.
- **Unified `AccountPopover`:** Houses current user, `Switch account` (username-only `?username=...` via atomic `signOutSafely`, never passwords), and `Sign out`.
- **Front Desk POS:** Centered single-column `PatientFinder` when no patient is selected; 2-pane split (`1fr` + `380px` ledger with sticky `.opd-glass-dock` checkout footer) at `xl:` (`>= 1280px`). Below `xl:`, a floating `.opd-glass-pill` dock opens `BillLedgerPane` inside a `Sheet`.
- **Worklist + Result Entry:** Compact 2-row header + `Filter` `Popover`, split master-detail (`288px` at `lg:`, `320px` at `xl:` + `1fr`) at `lg:` (`>= 1024px`). Below `lg:`, selecting a case opens `/result-entry?orderId=...`.
- **Result Grids & Scans:** `ResultRowsGrid` uses borderless-at-rest inputs, surgical `border-l-2` abnormal/review accents, and stacked mobile cards below `640px` (zero horizontal scroll at `390px`). `AttachmentOcrPanel` stays collapsed as `Attach scan` until used; its modal pairs a floating `.opd-glass-pill` zoom/rotate dock with a `Document | Values` toggle below `lg:`.

---

## 5. Quiet Status & Progressive Onboarding

- **`PatientStrip`:** Sticky frosted `.opd-glass-strip` identity bar (`Avatar`, name, age/sex, `CopyChip` UHID, mobile, amber `Due` action button only when `duesPaise > 0`, `Change` + `…` menu).
- **`OrderStageStatus`:** Single-word `StatusDot` replacing noisy 4-circle chains; hovering reveals the compact 4-step breakdown (`Billed · Sample · Result · Signed`).
- **Auto-hiding Admin Setup pill:** `Admin > Staff` reads `api.users.getSetupStatus` (bounded indexed server query unaffected by UI filters) and shows `Setup: N left` in `PageHeader` only while items remain incomplete; it vanishes automatically once configured.
- **Minimal `/login`:** Centered floating `.opd-glass-login` card over `.opd-ambient-canvas` with zero fake specimen cards or 4-icon marketing strips.

---

## 6. Motion Grammar

All motion primitives live in `src/lib/motion.ts` and respect `prefers-reduced-motion: reduce`.

- **Curves & Springs:** `EASE_OPTICAL`, `SPRING_OVERLAY` for glass sheets/dialogs, `SPRING_THUMB` (`460/36/0.85`) for sliding thumbs, `SPRING_POP` for H/L flags.
- **State feedback:** `ActionStateButton`, `StatefulIcon`, and `CopyChip` animate `idle → loading → success → idle`.
- **Spatial continuity (`layoutId`):** `Tabs`, `ToggleGroup` glass thumb, desktop/mobile nav pills (isolated via `<LayoutGroup>`), Worklist active bar, and sibling test pills.
- **Numeric feedback:** `RupeeDisplay animate` springs live bill totals and Admin `Collected` hero KPI.
- **Highlights:** `.opd-feedback-wash` flashes rows filled by scanned analyzer values.

---

## 7. Copy & Security Discipline

- Short operational copy only; never show dev/schema jargon (`integer paise`, `IST rollups`, `immutable`, `OCR`, `actor`) in staff-facing UI.
- One primary CTA per view/pane; secondary actions use `outline`, `ghost`, or `link`.
- OS-aware keyboard hints (`⌘↵`/`Ctrl+↵`, `⌘K`/`Ctrl+K`).
- Never embed hardcoded credentials in client code; never weaken server RBAC (`requireDoctorForSignOff`).
