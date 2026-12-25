import { ConvexError } from "convex/values";

export function assertNonNegativePaise(value: number, fieldName: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    const label =
      fieldName === "billDiscountPaise"
        ? "Discount"
        : fieldName === "receivedPaise"
          ? "Received amount"
          : fieldName === "amountPaise"
            ? "Amount"
            : fieldName === "lineDiscountPaise"
              ? "Line discount"
              : fieldName === "unitPricePaise"
                ? "Unit price"
                : fieldName;
    throw new ConvexError(`${label} must be a valid non-negative amount.`);
  }
  return value;
}

export function assertPositiveQuantity(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 999) {
    throw new ConvexError("Quantity must be a whole number between 1 and 999.");
  }
  return value;
}

export function computeLineAmounts(
  unitPricePaise: number,
  quantity: number,
  lineDiscountPaise: number
): {
  lineGrossPaise: number;
  lineDiscountPaise: number;
  lineNetPaise: number;
} {
  assertNonNegativePaise(unitPricePaise, "unitPricePaise");
  assertPositiveQuantity(quantity);
  assertNonNegativePaise(lineDiscountPaise, "lineDiscountPaise");

  const lineGrossPaise = unitPricePaise * quantity;
  if (!Number.isSafeInteger(lineGrossPaise)) {
    throw new ConvexError("Line amount exceeds supported range.");
  }
  if (lineDiscountPaise > lineGrossPaise) {
    throw new ConvexError("Line discount cannot exceed line amount.");
  }
  return {
    lineGrossPaise,
    lineDiscountPaise,
    lineNetPaise: lineGrossPaise - lineDiscountPaise,
  };
}
