# OPD Desk: project brief (v2, updated after seeing the current system)

## What this is
A prototype web app for a hospital in India, replacing an old ERP (Rely).
Cover the daily flow they use now, in far fewer screens. Do not copy the old layout.
Fake data only. Never copy names or records from the old system.

## Main flow
Register or find patient -> create bill (consults, tests, packages) ->
collect sample -> enter result -> doctor signs off -> print report.

## Stack
- Vite, React, TypeScript (strict), Tailwind CSS, shadcn/ui, React Router
- Convex, local deployment (`npx convex dev`; there is no `--local` flag)
- Convex Auth v2 (`@convex-dev/auth@2.1.0`), username and password. No v1 patterns.
- Check current official docs before writing Convex code.
- Follow `DESIGN.md` for all UI colors, typography, patient strip, keyboard shortcuts, motion, and states.

## Roles (one per user)
| Role | Can do |
|---|---|
| admin | Staff, services, prices, daily collection. Can view all screens. |
| reception | Register, bill, take payment, print. |
| lab | Collect samples, enter results, save drafts. |
| doctor | Review and sign off reports. Only doctors sign off. |

## Screens
1. **Front desk:** search by mobile, name or UHID; register; edit; bill; print.
2. **Worklist:** lab and radiology orders, filter by status, department and date.
   Pending and completed are filters of one list, not separate pages.
3. **Result entry:** patient header, other tests on the same lab number,
   template picker, simple rich text editor, save draft, sign off, print.
4. **Admin:** staff, services, daily collection.

## Fields
- Patient: title, first/middle/last name, mobile, second mobile, DOB or age (Y/M/D),
  gender, category (default GENERAL), doctor, referred by (default SELF), address,
  city/district, state (default ASSAM), PIN, next of kin and relation.
  Only name, mobile, gender and age are required in the prototype.
- Bill: lines (service, rate, qty, discount), remarks, discount category and approver,
  home collector, payment mode, received, due. Option to print without showing discount.
- Order: lab number, case number, department, sample type, status, sample and report times.

## Rules
1. Check the role inside every public query and mutation. Inactive users are blocked at once.
2. No open signup. Seed the first users with a script; only admins create accounts.
3. Money in integer paise. Business dates in IST.
4. A mobile number can belong to several family members.
5. Generate UHID, bill and lab numbers inside mutations.
6. Indexes and pagination; no unbounded `.collect()`.
7. Never delete patients or bills; cancel and log.
8. A signed report cannot be edited silently; an amendment is a new logged version.

## Build order
Stop after each step, say how to test it, and wait for approval.
1. Setup, login, roles, seed script, admin staff screen
2. Patient search, register, edit
3. Services, billing, receipt print
4. Orders worklist and sample collection
5. Result entry, sign off, report print
6. Daily collection

## Not yet (confirm with hospital first)
Doctor consultation notes and prescriptions, numeric reference ranges, PCPNDT Form F,
pharmacy, inpatient, insurance, barcode stickers, WhatsApp, data migration.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
