import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  paiseToRupeesInput,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  rupeesInputToPaise,
  type PaymentModeValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

export function CollectDueDialog({
  bill,
  isOffline,
  onOpenChange,
  onCollected,
}: {
  bill: Doc<"bills"> | null;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onCollected: (message: string) => void;
}) {
  const recordDuePayment = useMutation(api.collection.recordDuePayment);
  const [amountInput, setAmountInput] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentModeValue>("cash");
  const [paymentRef, setPaymentRef] = useState("");
  const [idemKey, setIdemKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (bill) {
      setAmountInput(paiseToRupeesInput(bill.duePaise));
      setPaymentMode("cash");
      setPaymentRef("");
      setIdemKey(createIdempotencyKey());
      setError(null);
    }
  }, [bill?._id]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bill) return;
    setError(null);

    if (isOffline) {
      setError("Offline — cannot record payment until connection returns.");
      return;
    }

    const amountPaise = rupeesInputToPaise(amountInput);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a positive payment amount (up to 2 decimal places).");
      return;
    }
    if (amountPaise > bill.duePaise) {
      setError(
        `Amount cannot exceed remaining due (${formatPaise(bill.duePaise)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await recordDuePayment({
        billId: bill._id,
        expectedVersion: bill.version,
        amountPaise,
        paymentMode,
        paymentRef:
          paymentMode !== "cash" && paymentRef.trim()
            ? paymentRef.trim()
            : undefined,
        idempotencyKey: idemKey,
      });
      onOpenChange(false);
      onCollected(
        res.remainingDuePaise === 0
          ? `Settled full due (${formatPaise(amountPaise)}) for ${bill.billNo}.`
          : `Collected ${formatPaise(amountPaise)} for ${bill.billNo}. Remaining due ${formatPaise(res.remainingDuePaise ?? 0)}.`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Could not record due payment."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={bill !== null}
      onOpenChange={(open) => {
        if (!open) setError(null);
        onOpenChange(open);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Collect due</DialogTitle>
          <DialogDescription>
            {bill && (
              <span className="tabular-nums">
                <span className="opd-mono">{bill.billNo}</span> ·{" "}
                {bill.patientSnapshot.fullName} · Remaining{" "}
                <strong className="text-warning">
                  {formatPaise(bill.duePaise)}
                </strong>
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="due-amount">Amount (₹)</Label>
              <Input
                id="due-amount"
                type="text"
                inputMode="decimal"
                autoFocus
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="text-right tabular-nums"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Payment mode</Label>
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Payment mode"
                value={paymentMode}
                onValueChange={(next) => {
                  if (next) setPaymentMode(next as PaymentModeValue);
                }}
                disabled={submitting || isOffline}
                className="w-full"
              >
                {PAYMENT_MODES.map((mode) => (
                  <ToggleGroupItem key={mode} value={mode} className="flex-1">
                    {PAYMENT_MODE_LABELS[mode]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            {paymentMode !== "cash" && (
              <div className="space-y-1.5">
                <Label htmlFor="due-ref">Payment reference</Label>
                <Input
                  id="due-ref"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="UPI ref / transaction ID"
                  className="tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>
            )}

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || isOffline}>
              {submitting ? "Recording..." : "Collect due"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
