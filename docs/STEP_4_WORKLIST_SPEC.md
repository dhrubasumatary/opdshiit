# Step 4 Spec — Unified Worklist & Sample Collection

> **Scope:** Replace legacy Rely's split `Lab Orders` (`PENDING`) and `Lab Completed Reports` (`COMPLETED`) tabs with **one live reactive Worklist** supporting status, department, and IST date filters, grouped orders per `Lab No`, and one-click sample collection.
> **Strictly follows `DESIGN.md`:** Light theme, minimal chrome, calm table rows, no rainbow badges, no unbounded `.collect()`.

---

## 1. Convex Schema Addition (`convex/schema.ts`)

Add **`orders`** (1 document per reportable service line created automatically inside `bills.create`):

```ts
orders: defineTable({
  billId: v.id("bills"),
  billNo: v.string(),
  labNo: v.string(), // Shared across all reportable tests on the same bill
  caseNo: v.optional(v.string()),
  patientId: v.id("patients"),
  patientSnapshot: v.object({
    uhid: v.string(),
    fullName: v.string(),
    ageLabel: v.string(),
    gender: patientGenderValidator,
    mobile: v.string(),
    referredBy: v.string(),
  }),
  serviceId: v.id("services"),
  serviceCode: v.string(),
  serviceName: v.string(),
  department: serviceDepartmentValidator,
  sampleType: v.optional(v.string()),
  businessDate: v.string(), // IST YYYY-MM-DD
  status: v.union(
    v.literal("pending_sample"),
    v.literal("sample_collected"),
    v.literal("draft_entered"),
    v.literal("signed_off"),
    v.literal("cancelled")
  ),
  sampleCollectedAt: v.optional(v.number()),
  sampleCollectedBy: v.optional(v.id("users")),
  sampleCollectedByName: v.optional(v.string()),
  signedOffAt: v.optional(v.number()),
  signedOffBy: v.optional(v.id("users")),
  signedOffByName: v.optional(v.string()),
  version: v.number(),
  createdAt: v.number(),
  updatedAt: v.number(),
})
  .index("by_billId", ["billId"])
  .index("by_labNo", ["labNo"])
  .index("by_businessDate_status", ["businessDate", "status", "createdAt"])
  .index("by_businessDate_dept", ["businessDate", "department", "createdAt"])
  .index("by_businessDate_dept_status", [
    "businessDate",
    "department",
    "status",
    "createdAt",
  ])
  .index("by_patient_createdAt", ["patientId", "createdAt"]);
```

---

## 2. Order Spawning & Bill Cancellation Coupling

- **Inside `bills.create`:**
  - For each service item with `requiresReport === true`, insert 1 `orders` row with `status: "pending_sample"` and the bill's `labNo`.
  - For each package item, expand its `serviceIds` and insert 1 `orders` row per included service where `requiresReport === true`, all sharing the same `labNo`.
- **Inside `bills.cancel`:**
  - Look up all orders via `by_billId` (bounded per bill, typically 1–15 tests).
  - If any order is already `signed_off`, reject cancellation (`CANNOT_CANCEL_SIGNED_BILL`) unless explicitly handled later.
  - Otherwise patch all non-cancelled orders on that bill to `status: "cancelled"` and log in `auditLogs`.

---

## 3. Queries & Mutations (`convex/orders.ts`)

| Function | Allowed Roles | Behavior |
| :--- | :--- | :--- |
| `orders.listWorklist` | `["lab", "doctor", "admin"]` | Paginated (`paginationOptsValidator`) filtered by `businessDate` (defaults to today IST), optional `status`, optional `department`. Uses the matching composite index (`by_businessDate_dept_status`, `by_businessDate_status`, `by_businessDate_dept`, or `by_businessDate_status` range). **Never calls `.collect()`.** |
| `orders.listByLabNo` | `["lab", "doctor", "admin"]` | Bounded `.withIndex("by_labNo", ...).take(50)` — powers the grouped-tests panel in Result Entry ("Other tests on the same lab number"). |
| `orders.getById` | `["lab", "doctor", "admin"]` | Single order lookup for Result Entry. |
| `orders.collectSample` | `["lab", "admin"]` | Requires `orderId`, `expectedVersion`. Allowed only from `pending_sample` → `sample_collected`. Stamps `sampleCollectedAt = Date.now()`, `sampleCollectedBy`, `sampleCollectedByName`, increments `version`, writes `order.sample_collected` to `auditLogs`. |
| `orders.collectLabSamples` | `["lab", "admin"]` | Convenience batch mutation for a single `labNo`: marks all `pending_sample` orders on that `labNo` as `sample_collected` atomically in one click. |

*Role check note:* `reception` is **blocked** (`FORBIDDEN`) from `orders.listWorklist`, `orders.collectSample`, and `orders.listByLabNo` per `SCREEN_ACCESS` in `convex/lib/constants.ts`.

---

## 4. Worklist UI Spec (`src/pages/WorklistPage.tsx`)

- **Single unified list** (no separate Pending vs Completed pages):
  - **Filter bar:**
    1. IST Date selector (`Today` | `Yesterday` | date input).
    2. Status filter tabs/pills: `All`, `Pending sample`, `Collected`, `Draft`, `Signed` (default for `lab`: `Pending sample`; default for `doctor`: `Draft` / awaiting sign-off).
    3. Department filter select (`All`, `Hematology`, `Biochemistry`, `Microbiology`, `Histopathology`, `Radiology`).
  - **Table columns:** `Lab No` (tabular) · `Patient (Name, Age/Sex, UHID)` · `Test & Dept` · `Sample` · `Status` · `Action`.
  - **Per-row primary action:**
    - `pending_sample` → **`Collect sample`** button (optimistic feedback wash `#E6F2F4` → white in `180ms`, rolls back cleanly on error).
    - `sample_collected` / `draft_entered` → **`Open result`** link to `/result-entry?orderId=<id>`.
    - `signed_off` → **`View / Print`** link to `/result-entry?orderId=<id>`.
  - **States per `DESIGN.md`:** `40px` flat skeleton rows while loading; `"No orders match these filters"` + `Clear filters` when empty; inline red alert + `Retry` on error; slim amber offline banner with mutations disabled.

---

## 5. Step 4 `convex-test` Checklist (`tests/worklist.test.ts`)
1. Creating a bill with a package + individual test spawns the exact expected `orders` rows sharing one `labNo`.
2. `reception` is rejected (`FORBIDDEN`) from worklist queries and `collectSample`.
3. `collectSample` transitions `pending_sample` → `sample_collected`, stamps `sampleCollectedAt`, writes `auditLogs`, and rejects stale `expectedVersion` or invalid transitions (e.g., collecting an already `signed_off` or `cancelled` order).
4. `listWorklist` filters cleanly by IST `businessDate`, `department`, and `status` using pagination.
5. Cancelling a bill marks its pending orders as `cancelled`.
