import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { toIstBusinessDate } from "../convex/lib/dates";

const modules = import.meta.glob([
  "../convex/**/*.ts",
  "!../convex/**/*.test.ts",
]);

const TEST_PASSWORD = "OpdTest!Password#92";

function createTestConvex() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerUsername(t);
  registerPassword(t);
  return t;
}

async function signIn(t: ReturnType<typeof createTestConvex>, username: string) {
  const result = await t.mutation(api.auth.signInWithUsernamePassword, {
    username,
    password: TEST_PASSWORD,
  });
  if (result.status !== "complete") {
    throw new Error(`Sign-in failed for ${username}`);
  }
  return t.withIdentity(sessionIdentity(result.tokens));
}

describe("Step 6 daily collection, dues ledger, and reconciliation", () => {
  test("IST midnight boundary maps 18:29:59Z to 2026-12-24 and 18:30:00Z to 2026-12-25", () => {
    const beforeMidnightIst = Date.parse("2026-12-24T18:29:59Z");
    const atMidnightIst = Date.parse("2026-12-24T18:30:00Z");

    expect(toIstBusinessDate(beforeMidnightIst)).toBe("2026-12-24");
    expect(toIstBusinessDate(atMidnightIst)).toBe("2026-12-25");
  });

  test("enforces admin-only daily summary/drilldown and front-desk pending dues access", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });

    const admin = await signIn(t, "admin");
    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const doctor = await signIn(t, "doctor");
    const today = toIstBusinessDate();

    for (const actor of [reception, lab, doctor]) {
      await expect(
        actor.query(api.collection.getDailySummary, { businessDate: today })
      ).rejects.toThrow(/FORBIDDEN/);
      await expect(
        actor.query(api.collection.listDailyBills, {
          businessDate: today,
          paginationOpts: { numItems: 10, cursor: null },
        })
      ).rejects.toThrow(/FORBIDDEN/);
      await expect(
        actor.query(api.collection.listDailyDuePayments, {
          businessDate: today,
          paginationOpts: { numItems: 10, cursor: null },
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }

    // Admin gets zeroed O(1) summary for empty date.
    const empty = await admin.query(api.collection.getDailySummary, {
      businessDate: "2026-01-01",
    });
    expect(empty.grossPaise).toBe(0);
    expect(empty.totalCollectedPaise).toBe(0);
    expect(empty.billCount).toBe(0);

    // Lab/doctor blocked from listPendingDues; reception & admin allowed.
    for (const actor of [lab, doctor]) {
      await expect(
        actor.query(api.collection.listPendingDues, {
          paginationOpts: { numItems: 10, cursor: null },
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }
    await expect(
      reception.query(api.collection.listPendingDues, {
        paginationOpts: { numItems: 10, cursor: null },
      })
    ).resolves.toMatchObject({ page: [] });
  });

  test("recordDuePayment settles partial bill, updates counters & payment split, respects idempotency, and blocks cancel", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const admin = await signIn(t, "admin");
    const lab = await signIn(t, "lab");
    const today = toIstBusinessDate();

    const services = await reception.query(api.services.listActive, {});
    const usg = services.find((s) => s.code === "USG-ABD")!; // 120000 paise
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Pranab Kalita",
      mobile: "9435077812",
      ageYears: 64,
      gender: "male",
    });

    const bill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: usg._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 50000,
      idempotencyKey: "coll-bill-1",
    });

    // Lab cannot record due payment.
    await expect(
      lab.mutation(api.collection.recordDuePayment, {
        billId: bill.billId,
        expectedVersion: 1,
        amountPaise: 30000,
        paymentMode: "upi",
        idempotencyKey: "lab-forbid",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // Invalid amounts rejected.
    await expect(
      reception.mutation(api.collection.recordDuePayment, {
        billId: bill.billId,
        expectedVersion: 1,
        amountPaise: 0,
        paymentMode: "upi",
        idempotencyKey: "bad-zero",
      })
    ).rejects.toThrow(/greater than 0/);

    await expect(
      reception.mutation(api.collection.recordDuePayment, {
        billId: bill.billId,
        expectedVersion: 1,
        amountPaise: 80000,
        paymentMode: "upi",
        idempotencyKey: "bad-over",
      })
    ).rejects.toThrow(/exceed remaining due/);

    // Partial settlement via UPI.
    const pay1 = await reception.mutation(api.collection.recordDuePayment, {
      billId: bill.billId,
      expectedVersion: 1,
      amountPaise: 30000,
      paymentMode: "upi",
      paymentRef: "UPI-123",
      idempotencyKey: "due-idem-1",
    });
    expect(pay1.remainingDuePaise).toBe(40000);
    expect(pay1.status).toBe("partial");
    expect(pay1.replayed).toBe(false);

    // Replay returns same paymentId without double-charging.
    const replay = await reception.mutation(api.collection.recordDuePayment, {
      billId: bill.billId,
      expectedVersion: 1,
      amountPaise: 30000,
      paymentMode: "upi",
      idempotencyKey: "due-idem-1",
    });
    expect(replay.replayed).toBe(true);
    expect(replay.paymentId).toBe(pay1.paymentId);

    // Final settlement via Card flips bill to paid and patient dues to 0.
    const pay2 = await reception.mutation(api.collection.recordDuePayment, {
      billId: bill.billId,
      expectedVersion: 2,
      amountPaise: 40000,
      paymentMode: "card",
      idempotencyKey: "due-idem-2",
    });
    expect(pay2.remainingDuePaise).toBe(0);
    expect(pay2.status).toBe("paid");

    expect(
      (await reception.query(api.patients.getById, { patientId }))?.duesPaise
    ).toBe(0);

    const summary = await admin.query(api.collection.getDailySummary, {
      businessDate: today,
    });
    // Same-day settlements fold into collectedPaise and decrement duePaise so Collected + Due = Net.
    expect(summary.grossPaise).toBe(120000);
    expect(summary.netPaise).toBe(120000);
    expect(summary.collectedPaise).toBe(120000);
    expect(summary.oldDuesCollectedPaise).toBe(0);
    expect(summary.duePaise).toBe(0);
    expect(summary.totalCollectedPaise).toBe(120000);
    expect(summary.byPaymentMode.cash).toBe(50000);
    expect(summary.byPaymentMode.upi).toBe(30000);
    expect(summary.byPaymentMode.card).toBe(40000);

    // Full-day bounded export query returns today's bill for admin, rejects non-admins.
    const exported = await admin.query(api.collection.exportDailyBills, {
      businessDate: today,
    });
    expect(exported.rows).toHaveLength(1);
    expect(exported.truncated).toBe(false);
    await expect(
      reception.query(api.collection.exportDailyBills, { businessDate: today })
    ).rejects.toThrow(/FORBIDDEN/);

    // Cross-day due settlement credits today's oldDuesCollectedPaise without mutating yesterday's duePaise.
    const priorBill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: usg._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 50000,
      idempotencyKey: "coll-bill-crossday",
    });
    const priorDate = "2026-01-10";
    await t.run(async (ctx) => {
      await ctx.db.patch("bills", priorBill.billId, {
        businessDate: priorDate,
      });
      await ctx.db.insert("dailyCounters", {
        businessDate: priorDate,
        billCount: 1,
        cancelledCount: 0,
        grossPaise: 120000,
        discountPaise: 0,
        netPaise: 120000,
        collectedPaise: 50000,
        oldDuesCollectedPaise: 0,
        duePaise: 70000,
        cancelledPaise: 0,
        byPaymentMode: { cash: 50000, upi: 0, card: 0, bank: 0, split: 0 },
        updatedAt: Date.now(),
      });
    });

    await reception.mutation(api.collection.recordDuePayment, {
      billId: priorBill.billId,
      expectedVersion: 1,
      amountPaise: 70000,
      paymentMode: "upi",
      idempotencyKey: "due-crossday-1",
    });

    const todayAfter = await admin.query(api.collection.getDailySummary, {
      businessDate: today,
    });
    expect(todayAfter.oldDuesCollectedPaise).toBe(70000);
    expect(todayAfter.byPaymentMode.upi).toBe(100000);
    const priorAfter = await admin.query(api.collection.getDailySummary, {
      businessDate: priorDate,
    });
    expect(priorAfter.collectedPaise).toBe(50000);
    expect(priorAfter.duePaise).toBe(70000);

    // Due-settled bills cannot be cancelled directly.
    await expect(
      reception.mutation(api.bills.cancel, {
        billId: bill.billId,
        expectedVersion: 3,
        reason: "Trying to cancel settled bill",
      })
    ).rejects.toThrow(/CANNOT_CANCEL_BILL_WITH_DUE_PAYMENTS/);

    const payments = await admin.query(api.collection.listDailyDuePayments, {
      businessDate: today,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(payments.page).toHaveLength(3);

    const byBill = await reception.query(api.collection.listDuePaymentsByBill, {
      billId: bill.billId,
    });
    expect(byBill).toHaveLength(2);
    expect(byBill.map((p) => p.paymentMode)).toEqual(["upi", "card"]);
    await expect(
      lab.query(api.collection.listDuePaymentsByBill, { billId: bill.billId })
    ).rejects.toThrow(/FORBIDDEN/);

    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.some((l) => l.action === "bill.due_collected")).toBe(true);

    // effectiveModes surfaces mixed cash + upi + card settlements on listDailyBills.
    const dayBills = await admin.query(api.collection.listDailyBills, {
      businessDate: today,
      paginationOpts: { numItems: 20, cursor: null },
    });
    const settledBill = dayBills.page.find((b) => b._id === bill.billId);
    expect(settledBill?.effectiveModes).toEqual(["cash", "upi", "card"]);

    // Drift counter artificially, then verify recomputeDailyCounter restores exact math.
    await t.run(async (ctx) => {
      const counter = await ctx.db
        .query("dailyCounters")
        .withIndex("by_businessDate", (q) => q.eq("businessDate", today))
        .unique();
      await ctx.db.patch("dailyCounters", counter!._id, {
        duePaise: 999999,
        oldDuesCollectedPaise: 999999,
      });
    });
    const recomputed = await t.mutation(
      internal.collection.recomputeDailyCounter,
      { businessDate: today }
    );
    // Only `bill` belongs to `today` (fully settled); `priorBill` was patched to `priorDate`,
    // while its settlement occurred today -> oldDuesCollectedPaise: 70000.
    expect(recomputed.duePaise).toBe(0);
    expect(recomputed.oldDuesCollectedPaise).toBe(70000);
    expect(recomputed.collectedPaise).toBe(120000);
  });

  test("discounted bills appear in discounts drilldown and cancel reverses daily summary", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const admin = await signIn(t, "admin");
    const today = toIstBusinessDate();

    const services = await reception.query(api.services.listActive, {});
    const lft = services.find((s) => s.code === "LFT")!; // 65000 paise
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Neha Das",
      mobile: "8011264098",
      ageYears: 27,
      gender: "female",
    });

    const bill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: lft._id, quantity: 1 }],
      billDiscountPaise: 5000,
      discountCategory: "Senior",
      discountApprover: "Ananya Das",
      paymentMode: "upi",
      receivedPaise: 40000,
      idempotencyKey: "disc-cancel-1",
    });

    const discounted = await admin.query(api.collection.listDailyBills, {
      businessDate: today,
      discountedOnly: true,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(discounted.page).toHaveLength(1);
    expect(discounted.page[0].discountApprover).toBe("Ananya Das");

    await reception.mutation(api.bills.cancel, {
      billId: bill.billId,
      expectedVersion: 1,
      reason: "Cancelled before sample collection",
    });

    const summary = await admin.query(api.collection.getDailySummary, {
      businessDate: today,
    });
    expect(summary.grossPaise).toBe(0);
    expect(summary.discountPaise).toBe(0);
    expect(summary.netPaise).toBe(0);
    expect(summary.collectedPaise).toBe(0);
    expect(summary.duePaise).toBe(0);
    expect(summary.byPaymentMode.upi).toBe(0);
    expect(summary.cancelledCount).toBe(1);
    expect(summary.cancelledPaise).toBe(60000);
  });
});
