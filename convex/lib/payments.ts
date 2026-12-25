import { ConvexError } from "convex/values";
import type { PaymentLeg, PaymentMode } from "../schema";
import { assertNonNegativePaise } from "./money";

export type PaymentModeBreakdown = Partial<Record<PaymentMode, number>>;

/**
 * Validates payment legs when `mode === "split"`, returning normalized legs
 * and the exact per-mode breakdown map for `dailyCounters`.
 */
export function resolvePaymentLegsAndBreakdown(
  mode: PaymentMode,
  expectedPaise: number,
  rawLegs?: ReadonlyArray<{
    mode: "cash" | "upi" | "card" | "bank";
    amountPaise: number;
    ref?: string;
  }>
): {
  paymentLegs: PaymentLeg[] | undefined;
  breakdown: PaymentModeBreakdown;
} {
  if (mode !== "split") {
    return {
      paymentLegs: undefined,
      breakdown: { [mode]: expectedPaise },
    };
  }

  if (expectedPaise === 0) {
    return {
      paymentLegs: undefined,
      breakdown: { cash: 0 },
    };
  }

  if (!rawLegs || rawLegs.length < 2) {
    throw new ConvexError(
      "Split payment requires at least 2 payment modes with amounts > 0."
    );
  }

  const normalized: PaymentLeg[] = [];
  const breakdown: PaymentModeBreakdown = {};
  const distinctModes = new Set<string>();
  let sum = 0;

  for (const leg of rawLegs) {
    const amount = assertNonNegativePaise(leg.amountPaise, "paymentLeg.amountPaise");
    if (amount <= 0) {
      throw new ConvexError("Each split payment leg must be greater than 0.");
    }
    sum += amount;
    distinctModes.add(leg.mode);
    breakdown[leg.mode] = (breakdown[leg.mode] ?? 0) + amount;
    normalized.push({
      mode: leg.mode,
      amountPaise: amount,
      ref: leg.ref?.trim() || undefined,
    });
  }

  if (distinctModes.size < 2) {
    throw new ConvexError(
      "Split payment must combine at least 2 different payment modes."
    );
  }

  if (sum !== expectedPaise) {
    throw new ConvexError(
      "Split payment legs must sum exactly to the received amount."
    );
  }

  return {
    paymentLegs: normalized,
    breakdown,
  };
}

/**
 * Computes a mode breakdown map from a bill or duePayment row (handling legacy rows without `paymentLegs`).
 */
export function breakdownFromPayment(
  paymentMode: PaymentMode,
  amountPaise: number,
  paymentLegs?: ReadonlyArray<PaymentLeg>
): PaymentModeBreakdown {
  if (paymentLegs && paymentLegs.length > 0) {
    const out: PaymentModeBreakdown = {};
    for (const leg of paymentLegs) {
      out[leg.mode] = (out[leg.mode] ?? 0) + leg.amountPaise;
    }
    return out;
  }
  return { [paymentMode]: amountPaise };
}

export function negateBreakdown(
  breakdown: PaymentModeBreakdown
): PaymentModeBreakdown {
  const out: PaymentModeBreakdown = {};
  for (const [k, v] of Object.entries(breakdown)) {
    if (v !== undefined) {
      out[k as PaymentMode] = -v;
    }
  }
  return out;
}
