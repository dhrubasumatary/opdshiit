import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  paiseToRupeesInput,
  PAYMENT_MODE_LABELS,
  rupeesInputToPaise,
  type PaymentModeValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { useSession } from "../lib/session";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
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
import { UpiQrCard } from "./UpiQrCard";

const DUE_PAYMENT_MODES: ReadonlyArray<Exclude<PaymentModeValue, "split">> = [
  "cash",
  "upi",
  "card",
  "bank",
];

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
  const { canQuery } = useSession();
  const facility = useQuery(
    api.facility.get,
    canQuery && bill !== null ? {} : "skip"
  );
  const recordDuePayment = useMutation(api.collection.recordDuePayment);
  const [amountInput, setAmountInput] = useState("");
  const [paymentMode, setPaymentMode] =
    useState<Exclude<PaymentModeValue, "split">>("cash");
  const [paymentRef, setPaymentRef] = useState("");
  const [upiConfirmed, setUpiConfirmed] = useState(false);
  const [idemKey, setIdemKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (bill) {
      setAmountInput(paiseToRupeesInput(bill.duePaise));
      setPaymentMode("cash");
      setPaymentRef("");
      setUpiConfirmed(false);
      setIdemKey(createIdempotencyKey());
      setError(null);
    }
  }, [bill?._id]);

  const parsedAmountPaise = rupeesInputToPaise(amountInput) ?? 0;
  const needsUpiConfirm =
    paymentMode === "upi" &&
    parsedAmountPaise > 0 &&
    Boolean(facility?.upiVpa?.trim());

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
    if (needsUpiConfirm && !upiConfirmed) {
      setError("Confirm UPI receipt before recording payment.");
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
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setUpiConfirmed(false);
                }}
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
                  if (!next) return;
                  setPaymentMode(next as Exclude<PaymentModeValue, "split">);
                  setUpiConfirmed(false);
                }}
                disabled={submitting || isOffline}
                className="w-full"
              >
                {DUE_PAYMENT_MODES.map((mode) => (
                  <ToggleGroupItem key={mode} value={mode} className="flex-1">
                    {PAYMENT_MODE_LABELS[mode]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            {paymentMode === "upi" && parsedAmountPaise > 0 && bill && (
              <div className="space-y-2.5">
                <UpiQrCard
                  vpa={facility?.upiVpa}
                  payeeName={
                    facility?.upiPayeeName || facility?.hospitalName || "Clinic"
                  }
                  amountPaise={parsedAmountPaise}
                  note={bill.billNo}
                  merchantMode={facility?.upiMerchantMode}
                  mcc={facility?.upiMc}
                  txnRef={bill.billNo}
                  compact
                />
                {needsUpiConfirm && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-accent/60 px-3 py-2.5 text-xs text-foreground">
                    <Checkbox
                      checked={upiConfirmed}
                      onCheckedChange={(checked) => setUpiConfirmed(checked === true)}
                      disabled={submitting || isOffline}
                      className="mt-0.5"
                    />
                    <span className="tabular-nums">
                      Confirmed {formatPaise(parsedAmountPaise)} received in UPI app
                    </span>
                  </label>
                )}
              </div>
            )}

            {paymentMode !== "cash" && (
              <div className="space-y-1.5">
                <Label htmlFor="due-ref">
                  {paymentMode === "upi"
                    ? "UPI UTR / Ref (optional)"
                    : "Payment reference (optional)"}
                </Label>
                <Input
                  id="due-ref"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="Transaction ID"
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
            <Button
              type="submit"
              disabled={submitting || isOffline || (needsUpiConfirm && !upiConfirmed)}
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting
                ? "Recording..."
                : needsUpiConfirm
                  ? "Mark paid"
                  : "Collect due"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
