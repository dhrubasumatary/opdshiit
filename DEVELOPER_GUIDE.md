# OPD Desk — Developer Guide

OPD Desk is a prototype web app for a hospital in India replacing a legacy ERP (**Rely Healthcare Technologies**). It consolidates the daily outpatient and diagnostics workflow into four focused screens backed by real-time Convex queries and strict role-based access control.

> **Fake data only.** Never copy real patient names, phone numbers, or records from the legacy Rely system.

---

## 1. Tech Stack

- **Frontend:** Vite 6, React 19, TypeScript 5.8 (strict), Tailwind CSS v4, Radix / shadcn/ui, React Router 7, `@fontsource/ibm-plex-sans`
- **Backend:** Convex (`^1.52.0`) running an anonymous local deployment (`npx convex dev` — there is no `--local` flag)
- **Auth:** Convex Auth v2 (`@convex-dev/auth@2.1.0`), username & password only (no v1 patterns, no open signup)
- **Testing:** Vitest 4 + `convex-test` (`@edge-runtime/vm`)

---

## 2. Repository Map

```text
convex/
  convex.config.ts     # Mounts auth, authPassword, authUsername + optional SEED_USER_PASSWORD
  auth.ts              # Auth v2 setup; intentionally omits signUpWithUsernamePassword
  auth.config.ts       # Convex Auth provider config
  schema.ts            # users & auditLogs tables and indexes
  users.ts             # Public queries/mutations + createUser/onSignIn auth callbacks
  seed.ts              # Idempotent seedInitialUsers internal mutation
  lib/
    auth.ts            # requireUser, requireRole, requireDoctorForSignOff
    accounts.ts        # createStaffAccount, setStaffPassword, revokeAllUserSessions
    audit.ts           # recordAuditLog helper
    constants.ts       # ROLES, SCREEN_ACCESS, SIGN_OFF_ROLES, validation, home routes

src/
  main.tsx             # ConvexAuthProvider + BrowserRouter; requires VITE_CONVEX_URL
  App.tsx              # Routes, ProtectedRoute, HomeRedirect, extractErrorMessage
  components/
    AppShell.tsx       # Sticky header, role-filtered nav, IST business date, sign out
    OfflineBanner.tsx  # Offline indicator banner
    PatientStrip.tsx   # Reusable patient context strip
    ui/                # shadcn/ui primitives
  pages/
    LoginPage.tsx      # Username/password sign-in (no signup link)
    AdminPage.tsx      # Staff CRUD, filters, pagination, audit log tab
    FrontDeskPage.tsx  # Step 1 shell (expanded in Steps 2–3)
    WorklistPage.tsx   # Step 1 shell (expanded in Step 4)
    ResultEntryPage.tsx# Step 1 shell (expanded in Step 5)
  lib/
    format.ts          # getIstBusinessDate, formatIstDateTime, formatPaise
    utils.ts           # cn() Tailwind class helper

tests/
  roles.test.ts        # convex-test suite for auth, RBAC, session revocation, audit logs
```

Supporting docs: `AGENTS.md` (project brief, rules, build order, Convex agent rules), `DESIGN.md` (colors, typography, motion, shortcuts, states), and `README.md` (quick setup & Step 1 test checklist).

---

## 3. Auth, Roles & Security Model

### No Open Signup
- `convex/auth.ts` does **not** re-export `signUpWithUsernamePassword`.
- `convex/users.ts#createUser` always throws `ConvexError("SIGNUP_DISABLED")`.
- Accounts are created only via `seed:seedInitialUsers` or admin-only `users:createStaff`.

### Server-Side Enforcement
Every public Convex query and mutation calls helpers in `convex/lib/auth.ts`:
- `requireUser(ctx)` — requires a live session and `user.isActive === true` (throws `UNAUTHENTICATED` or `ACCOUNT_INACTIVE`).
- `requireRole(ctx, allowedRoles)` — enforces membership in `SCREEN_ACCESS` (throws `FORBIDDEN`).
- `requireDoctorForSignOff(ctx)` — restricts report sign-off strictly to `SIGN_OFF_ROLES` (`["doctor"]`).

| Role | Home Route | Accessible Screens | Can Sign Off Reports |
| :--- | :--- | :--- | :--- |
| `admin` | `/admin` | Front desk, Worklist, Result entry, Admin | **No** (doctor only) |
| `reception` | `/front-desk` | Front desk | No |
| `lab` | `/worklist` | Worklist, Result entry | No |
| `doctor` | `/worklist` | Worklist, Result entry | **Yes** |

### Session Revocation & Audit Logging
- `users:onSignIn` runs inside the sign-in transaction and throws `ACCOUNT_INACTIVE` for deactivated users, rolling back session creation.
- `users:setStaffActive` (deactivation) and `users:resetStaffPassword` immediately call `revokeAllUserSessions(ctx, userId)` so open browser tabs are signed out right away.
- Account mutations (`user.created`, `user.deactivated`, `user.reactivated`, `user.password_reset`) append immutable records to `auditLogs` via `recordAuditLog`.

---

## 4. Data Model (`convex/schema.ts`)

Currently (Step 1), only two tables exist:

- **`users`**: `name`, `username` (lowercased NFC-normalized), `role`, `isActive`, `createdAt`, `updatedAt`.
  - Indexes: `by_username`, `by_role`, `by_isActive`, `by_role_isActive`.
- **`auditLogs`**: `actorUserId?`, `actorName`, `action`, `targetTable`, `targetId`, `summary`, `metadata?`, `createdAt`.
  - Indexes: `by_createdAt`, `by_target` (`["targetTable", "targetId", "createdAt"]`).

---

## 5. Legacy Rely ERP Mapping

The old system (`Rely Healthcare Technologies`) splits daily tasks across separate pages and browser tabs. OPD Desk consolidates them according to `AGENTS.md`:

| Legacy Rely ERP | OPD Desk Screen / Feature | Status |
| :--- | :--- | :--- |
| `Registration` + `Edit Info` + `Create OPD Bill` (3 screens) | **Front desk** (`/front-desk`): search (mobile/name/UHID), register, edit, bill, receipt print | Planned (Steps 2–3) |
| `Lab Orders` (`PENDING`) + `Lab Completed Reports` (`COMPLETED`) | **Worklist** (`/worklist`): single list with status, department & date filters | Planned (Step 4) |
| `View/Edit` Result Entry + `Lab Template` rich text + `PRINT` / `NEW PRINT` | **Result entry** (`/result-entry`): patient header, grouped tests on same lab no, template picker, rich text editor, save draft, sign off, print | Planned (Step 5) |
| `OPD Bill` discount metadata (`Category`, `Auth`, `Home Collector`, `PRINT NO DISC`) | Front desk billing fields + immutable `auditLogs` + hide-discount print option | Planned (Step 3) |
| Staff management & daily totals | **Admin** (`/admin`): staff (done), services (Step 3), daily collection (Step 6) | Step 1 done |
| `OPD BOOK Sticker`, `PUSH PDF` / WhatsApp, numeric reference ranges, PCPNDT Form F, pharmacy, inpatient, insurance, data migration | Deferred pending confirmation with the hospital | **Do not build yet** |

---

## 6. Contributor Rules & Conventions

1. **Read installed Convex docs first:** Before editing Convex code, read `node_modules/convex/docs/what-to-use-when.md` and the relevant guide.
2. **Enforce roles on the server:** Never rely only on frontend route guards; call `requireUser` / `requireRole` / `requireDoctorForSignOff` in every public query and mutation.
3. **Money in integer paise:** Use `formatPaise()` from `src/lib/format.ts` (throws on non-integers).
4. **Business dates in IST (`Asia/Kolkata`):** Use `getIstBusinessDate()` / `formatIstDateTime()` from `src/lib/format.ts`.
5. **Indexes and pagination only:** Never use unbounded `.collect()`; use `.withIndex(...).paginate(paginationOpts)` like `users:listStaff` and `users:listAccountAuditLogs`.
6. **IDs inside mutations:** Generate UHID, bill numbers, and lab numbers inside mutations (never on the client).
7. **Shared family mobile numbers:** Do not enforce uniqueness on patient mobile numbers; multiple family members can share one number.
8. **No silent deletes or overwrites:** Never delete patients or bills (cancel and log). Signed reports cannot be silently edited; amendments create new logged versions.
9. **Passwords & validation:** Minimum 8 characters, no leading/trailing spaces, never hardcoded. Use `validateAppUsername` / `validateAppPassword` from `convex/lib/constants.ts`.
10. **Design system:** Follow `DESIGN.md` for palette, typography, keyboard shortcuts, motion, and states.

---

## 7. Build Order

Work one step at a time—stop after each step, explain how to test it, and wait for approval:

1. **Done:** Setup, login, roles, seed script, admin staff screen
2. Patient search, register, edit
3. Services, billing, receipt print
4. Orders worklist and sample collection
5. Result entry, sign off, report print
6. Daily collection

---

## 8. Local Setup & Verification

> On Windows PowerShell where script execution policy blocks `.ps1` shims, use `npm.cmd` and `npx.cmd`.

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Start local Convex backend** (keep running in terminal 1; generates `.env.local` and `.convex/`, both git-ignored):
   ```bash
   npx convex dev
   ```
3. **Seed initial fake users** (`admin`, `reception`, `lab`, `doctor` — idempotent, skips existing usernames):
   ```bash
   npx convex run seed:seedInitialUsers '{"password":"<your-dev-password>"}'
   ```
   *(PowerShell: `npx.cmd convex run seed:seedInitialUsers '{\"password\":\"<your-dev-password>\"}'`, or set `SEED_USER_PASSWORD` via `npx convex env set` and pass `'{}'`.)*
4. **Start Vite dev server** (terminal 2):
   ```bash
   npm run dev
   ```
5. **Verify before committing:**
   ```bash
   npm test          # runs tests/roles.test.ts via convex-test
   npm run typecheck # strict tsc -b --noEmit
   npm run build     # typecheck + production Vite bundle
   ```
