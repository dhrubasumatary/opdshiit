# OPD Desk — Design System

Goal: a calm, fast, uncluttered tool that hospital staff use all day. Light theme, one column where possible, one main action per screen, keyboard-friendly.

---

## 1. Principles

1. **Calm light theme.** Cool grey canvas, white work surfaces, dark ink. No dark mode, gradients, or loud colors.
2. **One deep teal for clickable things only.** Deep teal (`#0B5D6B`) marks clickable actions (primary button, links), the active nav underline, and keyboard focus rings. Static labels, quantities, and non-clickable badges stay dark or muted ink.
3. **Amber and red only for real warnings.**
   - **Amber:** any unpaid dues (`> ₹0.00`), unsaved draft warning, offline banner.
   - **Red:** errors, failed saves, deactivated accounts, destructive confirmation actions.
4. **Minimal chrome.** Few cards, few shadows, few borders, no redundant labels, badges, hints, or dividers.
5. **Single column, centred.** Prefer a focused centred column over split panes so reception looks at one task at a time.
6. **One main button per screen.** Secondary actions are quiet text links or subtle outlined buttons.
7. **Motion only as feedback.** Under `200ms`, confirming `saved`, `billed`, or `status changed`. Respect `prefers-reduced-motion: reduce`.

---

## 2. Color Tokens

| Role | Token | Hex | Usage |
|---|---|---|---|
| App canvas | `--bg-canvas` | `#F3F5F7` | Cool grey page backdrop |
| Work surface | `--bg-surface` | `#FFFFFF` | Forms, tables, patient strip, top bar |
| Subtle surface | `--bg-subtle` | `#F7F9FA` | Table header row |
| Hover surface | `--bg-hover` | `#EEF2F5` | Row hover |
| Selected surface | `--bg-selected` | `#E6F2F4` | Active list/dropdown option |
| Primary ink | `--ink-primary` | `#111C21` | Headings, patient name, totals |
| Secondary ink | `--ink-secondary` | `#43535B` | Body metadata, nav links |
| Muted ink | `--ink-muted` | `#64747C` | Placeholders, empty states, quiet hints |
| Hairline border | `--border-default` | `#DCE2E6` | Row and section separators |
| Input border | `--border-strong` | `#BFCAD0` | Inputs and secondary buttons |
| Primary (deep teal) | `--teal-600` | `#0B5D6B` | One main button per screen, active nav, focus ring |
| Primary hover | `--teal-700` | `#084954` | Hover/active state for primary button |
| Primary tint | `--teal-50` | `#E6F2F4` | Saved/billed confirmation wash |
| Amber warning ink | `--amber-700` | `#9A3D08` | Any dues > ₹0.00, offline banner |
| Amber surface | `--amber-50` | `#FEF6EA` | Dues chip, offline banner |
| Amber border | `--amber-200` | `#F2CFA0` | Dues chip, offline banner |
| Red error ink | `--red-700` | `#B42318` | Failed requests, inactive status, destructive actions |
| Red surface | `--red-50` | `#FDF2F2` | Error banners |
| Red border | `--red-200` | `#F3C4C0` | Error banners |

Shadows:
- Default work surfaces, top bar, patient strip: **none** (hairline `1px` border only).
- Dialogs and menus: `0 10px 28px rgba(17, 28, 33, 0.12)`.

---

## 3. Typography

- **One typeface:** `IBM Plex Sans` (bundled locally via `@fontsource/ibm-plex-sans` so offline use never breaks). Fallback: `"Segoe UI", system-ui, sans-serif`.
- **Tabular numbers:** `font-variant-numeric: tabular-nums lining-nums;` on all money, ages, phone numbers, UHIDs, dates, counts, and numeric table cells.
- **Minimum body size:** `14px`.

| Use | Size / Line-height | Weight |
|---|---|---|
| Screen title | `20px / 28px` | `600` |
| Patient name (strip) | `16px / 22px` | `600` |
| Section heading | `15px / 22px` | `600` |
| Body / table / input | `14px / 20px` | `400` (`500` emphasis) |
| Label / table header | `12px / 16px` | `500` |

---

## 4. Signature Element: Patient Strip

Pinned at the top directly below the `48px` top bar on every patient screen (`sticky top-[48px] z-20`). Always identical left-to-right:

```
Name    Age / Sex    UHID                         Dues ₹X.XX
```

- **Fields:** `Name`, `age/sex`, `UHID`, `dues`. Nothing else.
- **Surface:** white (`#FFFFFF`), bottom `1px` hairline (`#DCE2E6`), `3px` deep teal left accent (`#0B5D6B`).
- **Dues rule:**
  - `₹0.00`: calm muted ink (`Dues ₹0.00`).
  - Any dues `> ₹0.00`: **amber** (`Due ₹450.00`, `#FEF6EA` bg / `#9A3D08` text / `#F2CFA0` border).
- Hidden when no patient is picked (for example, on the opening Front desk search screen) and on Login / Admin.

---

## 5. Front Desk Flow (One Column, Centred)

Centered container (`max-w-[760px]`):

1. **Opening view (Search):**
   - One large patient search input (mobile, name, or UHID) and one primary **`New patient`** button. Nothing else on the canvas.
2. **After a patient is picked (Bill):**
   - Patient strip pinned at the top.
   - Centred **New bill** surface only:
     - **"Add test or service"** search box at the top, auto-focused when the bill opens. `Enter` adds the top match.
     - Line items with editable quantity (dark ink, `tabular-nums`) and a quiet remove button.
     - Small **"Add discount"** link revealing discount amount and approver fields (collapsed by default).
     - **Total** sits above payment.
     - **Payment mode** and **Received** sit side by side. **Received** auto-fills with the total while staying editable; if less than the total, show the due amount in amber.
     - One primary button: **`Save and print`** (`Ctrl+Enter` triggers the same action).
   - **Recent bills** stays collapsed below as a single quiet toggle row.
3. **Registration (New patient):**
   - Own short centred form with the 4 required fields only: **Name**, **Mobile**, **Gender**, **Age**.
   - All optional fields (title, middle/last name split if needed, second mobile, DOB, category, doctor, referred by, address, city/district, state, PIN, next of kin) live inside a collapsed **`More details`** toggle.
   - One primary **`Register patient`** button (plus quiet `Cancel`).

---

## 6. Keyboard & Focus

- Full keyboard navigation (`Tab`, `Shift+Tab`, `Enter` to submit or add top service match, `Esc` to close dialogs).
- On the bill screen, **`Ctrl+Enter`** triggers **Save and print**.
- Clear visible focus ring everywhere: `outline: 2px solid #0B5D6B; outline-offset: 2px;`.
- **`Ctrl+K`:** deferred until patient search is built in Step 2. Do not show `Ctrl+K` buttons or hints before then.

---

## 7. Motion (Feedback Only, `< 200ms`)

- **Saved / billed / status changed:** subtle `#E6F2F4` teal wash fading to white in `180ms ease-out`, or brief inline confirmation text.
- **Hover / focus / press:** `120ms ease-out` color/border transition.
- **Dialog open:** `140ms ease-out` opacity fade.
- Disable all motion under `prefers-reduced-motion: reduce`.

---

## 8. Screen States (Loading, Empty, Error, Offline)

| Screen | Loading | Empty | Error | Offline |
|---|---|---|---|---|
| **Login** | Button disabled with `"Signing in..."` | N/A | Inline red alert above submit; username preserved | Amber strip at top; submit disabled |
| **Front desk** | Subtle flat placeholder bars matching active view | Search prompt only (no extra cards) | Inline red alert preserving typed fields + `Retry` | Slim amber banner under top bar; saving/billing disabled |
| **Worklist** | Flat `40px` placeholder rows | `"No orders match these filters"` + `Clear filters` | Inline red bar above table + `Retry` | Slim amber banner; last rows readable; updates disabled |
| **Result entry** | Flat placeholders matching strip + editor | `"Select an order from the Worklist"` | Inline red bar preserving unsaved text + `Retry` | Slim amber banner; warns draft not yet synced; sign-off disabled |
| **Admin** | Flat `40px` placeholder rows | One-line empty message in table | Inline red alert preserving typed fields | Slim amber banner; mutating actions disabled |

---

## 9. Rules Check

- Light theme, cool grey canvas (`#F3F5F7`), white surfaces (`#FFFFFF`), dark ink (`#111C21`), one deep teal (`#0B5D6B`).
- One typeface (`IBM Plex Sans`), `tabular-nums`, body text `>= 14px`.
- One main button per screen.
- Few cards, few shadows, calm hairline dividers.
- Patient strip always shows `Name`, `age/sex`, `UHID`, `dues` (amber for any dues).
- No `Ctrl+K` until Step 2.
