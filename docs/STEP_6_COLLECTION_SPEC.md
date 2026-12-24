# Step 6 Spec — Daily Collection, Dues Ledger & Reconciliation

> **Scope:** Admin > Daily Collection tab giving the hospital owner/accountant an instant IST-day financial summary (`Gross`, `Discounts`, `Net`, `Collected`, `Due`, `Cancelled`, payment-mode split, discount audit, pending dues collection, and CSV export) with **zero unbounded `.collect()`** queries.
> **Strictly follows `DESIGN.md`:** Light theme (`#F3F5F7` / `#FFFFFF` / `#0B5D6B`), `IBM Plex Sans`, `tabular-nums` for every INR amount, amber strictly for unpaid dues `> ₹0.00`, red strictly for cancellations/shortfalls.

---

## 1. Schema & O(1) Rollup Design (`convex/schema.ts`)

Add **`dailyCounters`** (maintained atomically inside `bills.create`, `bills.cancel`, and `bills.collectDue`) and **`duePayments`** (for settling partial bills on a later day without mutating the original bill):

```ts
dailyCounters: defineTable({
  businessDate: v.string(), // IST YYYY-MM-DD
  billCount: v.number(),
  cancelledCount: v.number(),
  grossPaise: v.number(),
  discountPaise: v.number(),
  netPaise: v.number(),
  collectedPaise: v.number(), // Same-day bill receipts
  oldDuesCollectedPaise: v.number(), // Payments received today against earlier bills
  dueCreatedPaise: v.number(),
  cancelledPaise: v.number(),
  byPaymentMode: v.object({
    cash: v.number(),
    upi: v.number(),
    card: v.number(),
    bank: v.number(),
    split: v.number(),
  }),
  updatedAt: v.number(),
}).index("by_businessDate", ["businessDate"]),

duePayments: defineTable({
  billId: v.id("bills"),
  billNo: v.string(),
  patientId: v.id("patients"),
  businessDate: v.string(), // IST YYYY-MM-DD of collection
  amountPaise: v.number(), // Positive integer paise
  paymentMode: paymentModeValidator,
  paymentRef: v.optional(v.string()),
  idempotencyKey: v.string(),
  collectedBy: v.id("users"),
  collectedByName: v.string(),
  createdAt: v.number(),
})
  .index("by_billId", ["billId", "createdAt"])
  .index("by_businessDate", ["businessDate", "createdAt"])
  .index("by_idempotencyKey", ["idempotencyKey"]);
```

---

## 2. Queries & Mutations (`convex/analytics.ts` + `convex/bills.ts`)

| Function | Allowed Roles | Behavior |
| :--- | :--- | :--- |
| `analytics.getDailySummary` | `["admin"]` | Point-lookup on `dailyCounters` via `by_businessDate` (IST `YYYY-MM-DD`). Returns zeroed summary object if no bills exist for that date. **O(1) read — zero `.collect()`.** |
| `analytics.listDailyBills` | `["admin"]` | Paginated (`paginationOptsValidator`) via `bills.by_businessDate_status` (or `by_businessDate_createdAt`), optional `status` filter (`paid` / `partial` / `cancelled`) and `discountedOnly` view. |
| `analytics.listPendingDues` | `["admin", "reception"]` | Paginated list of `bills` with `status === "partial"` ordered oldest-first so reception/admin can settle balances. |
| `bills.collectDue` | `["reception", "admin"]` | Requires `billId`, `expectedVersion`, `amountPaise` (`1..bill.duePaise`), `paymentMode`, `idempotencyKey`. Checks `duePayments.by_idempotencyKey` first, inserts `duePayments`, decrements `bill.duePaise` (flips `bill.status` to `"paid"` when `0`) and `patients.duesPaise`, increments today's `dailyCounters.oldDuesCollectedPaise` + `byPaymentMode[paymentMode]`, and writes `bill.due_collected` to `auditLogs`. |

---

## 3. UI Spec (Admin > Daily Collection Tab)

- **Top Bar:** IST Date picker (`Today` | `Yesterday` | date input) + quiet **`Export CSV`** button (generates clean client-side CSV of the loaded day's bills for Tally/accountant).
- **Summary Strip (calm white card, hairline dividers, `tabular-nums`):**
  - `Gross Billed` · `Discounts` · `Net Billed` · `Collected Today` (`Same-day + Old dues`) · `Due Created` (amber if `> ₹0.00`) · `Cancelled` (red count/amount if `> 0`).
- **Payment Mode Breakdown Table:** `Cash`, `UPI`, `Card`, `Bank`, `Split`, and `Total Collected` — right-aligned `tabular-nums`.
- **Day Ledger Tabs (paginated tables):**
  1. **All Bills** (`Bill No`, `Time IST`, `Patient`, `Mode`, `Net`, `Paid`, `Due`, `Status`).
  2. **Discounts** (shows `Discount`, `Category`, `Approver`, `Cashier` — instant fraud/override visibility).
  3. **Pending Dues** (shows unpaid partial bills with 1-click **`Collect due`** dialog).

---

## 4. Step 6 `convex-test` Checklist (`tests/collection.test.ts`)
1. `reception`, `lab`, and `doctor` are rejected (`FORBIDDEN`) from `analytics.getDailySummary` and `analytics.listDailyBills`.
2. IST midnight boundary: a bill at `2026-12-24T18:29:59Z` (`23:59:59 IST`) lands in `2026-12-24`; a bill at `2026-12-24T18:30:00Z` (`00:00:00 IST`) lands in `2026-12-25`.
3. `bills.collectDue` reduces `bill.duePaise` and `patients.duesPaise`, flips `status` to `"paid"` when settled, updates today's `oldDuesCollectedPaise` and `byPaymentMode`, and respects `idempotencyKey`.
4. Cancelling a bill reverses `grossPaise`, `discountPaise`, `netPaise`, `collectedPaise`, `dueCreatedPaise`, and `byPaymentMode` while incrementing `cancelledCount` and `cancelledPaise`.
