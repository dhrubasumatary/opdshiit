# OPD Desk (Prototype)

A prototype web application for a hospital in India, replacing an outdated ERP workflow with fewer, faster screens. Fake data only.

## Stack

- Vite, React, TypeScript (strict), Tailwind CSS v4, shadcn/ui, React Router
- Convex (anonymous local deployment via `npx convex dev` — there is no `--local` flag)
- Convex Auth v2 (`@convex-dev/auth@2.1.0`), username and password, no open signup
- Vitest + `convex-test`

## Demo Assumptions (confirm with the hospital)

- No doctor consultation notes or prescriptions for now.
- Lab staff enter results; a doctor signs them off.
- All reports, including blood tests and ultrasound, use rich text templates. Blood test templates contain a simple table.
- Keep templates and services editable by admin, without code changes.

Other items deferred pending confirmation: numeric reference ranges, PCPNDT Form F, pharmacy, inpatient, insurance, barcode stickers, WhatsApp, and data migration.

## Local Setup

> On Windows PowerShell where script execution policy blocks `.ps1` shims, use `npm.cmd` and `npx.cmd`.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the anonymous local Convex backend (keep this terminal running):

   ```bash
   npx convex dev
   ```

   This creates `.env.local` with `VITE_CONVEX_URL` and stores local deployment state under `.convex/` (both git-ignored).

3. Seed the fake demo staff (`admin`, `reception`, `lab`, `doctor`), catalog, templates, branding, and optional sample day. Pass a password (minimum 8 characters, not a common password) via CLI argument or env var — passwords are never hardcoded:

   **Option A — CLI argument:**

   ```bash
   npx convex run seed:seedInitialUsers '{"password":"<your-dev-password>"}'
   npx convex run seed:seedCatalog '{}'
   npx convex run seed:seedTemplates '{}'
   npx convex run seed:seedFacilitySettings '{}'
   npx convex run seed:seedDemoDay '{}'
   ```

   *(In PowerShell, escape inner quotes: `npx.cmd convex run seed:seedInitialUsers '{\"password\":\"<your-dev-password>\"}'`.)*

   **Option B — Convex environment variable:**

   ```bash
   npx convex env set SEED_USER_PASSWORD "<your-dev-password>"
   npx convex run seed:seedInitialUsers '{}'
   npx convex run seed:seedCatalog '{}'
   npx convex run seed:seedTemplates '{}'
   npx convex run seed:seedFacilitySettings '{}'
   npx convex run seed:seedDemoDay '{}'
   ```

   All seed mutations are idempotent: re-running skips existing records. `seedDemoDay` defaults to today's IST date (pass `'{"businessDate":"YYYY-MM-DD"}'` to seed another date).

4. Start the frontend dev server in a second terminal:

   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — start Vite dev server
- `npm run typecheck` — strict TypeScript check (`tsc -b --noEmit`)
- `npm run build` — typecheck + production Vite build
- `npm test` — run `convex-test` role & auth test suite

## Step 1 Scope

- Local Convex deployment + `users` and `auditLogs` tables only
- Convex Auth v2 username/password login (no open signup; `signUpWithUsernamePassword` is not exported)
- Single role per user: `admin`, `reception`, `lab`, `doctor`
  - `admin`: can view all screens and manage staff, **cannot** sign off reports
  - `reception`: Front desk
  - `lab`: Worklist + Result entry (drafts)
  - `doctor`: Worklist + Result entry (only role allowed to sign off)
- Immediate session revocation on deactivation and password reset, plus server-side role and `isActive` checks inside every public query and mutation
- Account change audit logging (creation, deactivation, reactivation, password reset); login/logout events are not logged in Step 1
- Admin > Staff screen (paginated list with filters, create staff, deactivate/reactivate, reset password, audit log tab)
- Minimum password length: 8 characters

## How to Test Step 1

1. Run `npm test`, `npm run typecheck`, and `npm run build`.
2. With `npx convex dev` running and initial users seeded:
   - Open the Vite URL (usually `http://localhost:5173`). Confirm you land on `/login` with no signup link.
   - Sign in as `reception`, `lab`, `doctor`, and `admin` (using the password you supplied to the seed command) and verify each redirects to its home screen and only shows permitted navigation links.
   - Try navigating directly to `/admin` as `reception`, `lab`, or `doctor` — confirm access is restricted.
   - On `/result-entry`, verify `doctor` sees **Can sign off reports** while `lab` and `admin` see **Cannot sign off (doctor only)**.
   - As `admin`, open **Admin > Staff**:
     - Create a new staff user with an 8+ character password (try a shorter password first to confirm validation).
     - Sign in as that user in a second browser/incognito window.
     - Back as `admin`, deactivate that user (or reset their password) and confirm the other window is signed out immediately and cannot sign in while inactive (or with the old password).
     - Check the **Audit log** tab to verify creation, deactivation, reactivation, and password reset entries.
