import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
import { Printer } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  formatGenderShort,
  PAYMENT_MODE_LABELS,
} from "../../convex/lib/constants";
import { formatIstDateTime, formatPaise } from "../lib/format";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

export function BillReceiptPrint({
  bill,
  initialHideDiscount,
  initialPackagePrintMode,
  open,
  onOpenChange,
}: {
  bill: Doc<"bills"> | null;
  initialHideDiscount?: boolean;
  initialPackagePrintMode?: "summary" | "itemized";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [hideDiscount, setHideDiscount] = useState(false);
  const [packagePrintMode, setPackagePrintMode] = useState<
    "summary" | "itemized"
  >("summary");

  useEffect(() => {
    if (bill) {
      setHideDiscount(initialHideDiscount ?? bill.hideDiscountOnPrint);
      setPackagePrintMode(initialPackagePrintMode ?? bill.packagePrintMode);
    }
  }, [bill, initialHideDiscount, initialPackagePrintMode, open]);

  const duePayments = useQuery(
    api.collection.listDuePaymentsByBill,
    open && bill ? { billId: bill._id } : "skip"
  );

  if (!bill) return null;

  const paymentsLoading = open && duePayments === undefined;
  const hasPackages = bill.items.some((item) => item.kind === "package");
  const totalLineDiscountPaise = bill.items.reduce(
    (sum, item) => sum + item.lineDiscountPaise,
    0
  );
  const hasBillLevelDiscount = bill.discountPaise > totalLineDiscountPaise;
  const showDiscountRows = !hideDiscount && bill.discountPaise > 0;
  // When hiding discounts on a bill that has a bill-level discount, hide individual
  // line amounts so line items never visibly contradict Total Payable.
  const suppressLineAmounts = hideDiscount && hasBillLevelDiscount;

  const settlements = duePayments ?? [];
  const settledDuePaise = settlements.reduce(
    (sum, p) => sum + p.amountPaise,
    0
  );
  const initialReceivedPaise = Math.max(0, bill.receivedPaise - settledDuePaise);

  const sheetBody = (
    <>
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            OPD Desk
          </h2>
          <p className="text-xs text-secondary-foreground">
            Outpatient Billing Receipt
          </p>
        </div>
        <div className="text-right text-xs tabular-nums">
          <div className="opd-mono font-medium text-foreground">
            {bill.billNo}
          </div>
          {bill.labNo && (
            <div className="opd-mono text-secondary-foreground">
              Lab No: {bill.labNo}
            </div>
          )}
          <div className="text-muted-foreground">
            {formatIstDateTime(bill.createdAt)}
          </div>
        </div>
      </div>

      {bill.status === "cancelled" && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription className="font-medium">
            CANCELLED
            {bill.cancelledAt ? ` (${formatIstDateTime(bill.cancelledAt)})` : ""}
            {bill.cancelReason ? ` — ${bill.cancelReason}` : ""}
          </AlertDescription>
        </Alert>
      )}

      <div className="opd-print-avoid-break grid grid-cols-2 gap-x-6 gap-y-1.5 border-b border-border py-4 text-sm">
        <div>
          <span className="text-muted-foreground">Patient: </span>
          <span className="font-medium text-foreground">
            {bill.patientSnapshot.fullName}
          </span>
        </div>
        <div className="text-right">
          <span className="text-muted-foreground">UHID: </span>
          <span className="opd-mono text-xs text-foreground">
            {bill.patientSnapshot.uhid}
          </span>
        </div>
        <div className="tabular-nums">
          <span className="text-muted-foreground">Age / Sex: </span>
          <span className="text-foreground">
            {bill.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(bill.patientSnapshot.gender)}
          </span>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-muted-foreground">Mobile: </span>
          <span className="text-foreground">{bill.patientSnapshot.mobile}</span>
        </div>
      </div>

      <div className="mt-4">
        <Table>
          <TableHeader className="bg-transparent">
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-0">Item</TableHead>
              <TableHead className="px-2 text-right">Qty</TableHead>
              <TableHead className="px-0 text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bill.items.map((item, idx) => {
              const displayAmount = hideDiscount
                ? item.lineNetPaise
                : item.lineGrossPaise;
              return (
                <TableRow
                  key={`${item.code}-${idx}`}
                  className="hover:bg-transparent"
                >
                  <TableCell className="px-0 pr-4 align-top">
                    <div className="font-medium text-foreground">
                      {item.name}
                    </div>
                    <div className="opd-mono text-xs text-muted-foreground">
                      {item.code}
                    </div>
                    {item.kind === "package" &&
                      packagePrintMode === "itemized" &&
                      item.includedServices &&
                      item.includedServices.length > 0 && (
                        <ul className="mt-1 space-y-0.5 pl-3 text-xs text-secondary-foreground">
                          {item.includedServices.map((svc) => (
                            <li key={svc.code}>
                              · {svc.name} ({svc.code})
                            </li>
                          ))}
                        </ul>
                      )}
                  </TableCell>
                  <TableCell className="px-2 text-right align-top tabular-nums">
                    {item.quantity}
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-0 text-right align-top font-medium tabular-nums">
                    {suppressLineAmounts
                      ? "Included"
                      : formatPaise(displayAmount)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {suppressLineAmounts && (
        <p className="mt-2 text-xs text-muted-foreground">
          Bill-level pricing applied to total below.
        </p>
      )}

      <div className="opd-print-avoid-break mt-4 space-y-1.5 border-t border-border pt-3 text-sm tabular-nums">
        {showDiscountRows && (
          <>
            <div className="flex justify-between text-secondary-foreground">
              <span>Gross</span>
              <span>{formatPaise(bill.grossPaise)}</span>
            </div>
            <div className="flex justify-between text-secondary-foreground">
              <span>
                Discount
                {bill.discountCategory ? ` (${bill.discountCategory})` : ""}
              </span>
              <span>−{formatPaise(bill.discountPaise)}</span>
            </div>
          </>
        )}

        <div className="flex justify-between pt-1 text-base font-semibold text-foreground">
          <span>Total</span>
          <span>{formatPaise(bill.netPaise)}</span>
        </div>

        {paymentsLoading ? (
          <div className="text-xs text-muted-foreground">
            Loading payment records...
          </div>
        ) : settlements.length === 0 ? (
          <div className="flex justify-between text-secondary-foreground">
            <span>
              Received ({PAYMENT_MODE_LABELS[bill.paymentMode]}
              {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
            </span>
            <span>{formatPaise(bill.receivedPaise)}</span>
          </div>
        ) : (
          <>
            {initialReceivedPaise > 0 && (
              <div className="flex justify-between text-secondary-foreground">
                <span>
                  Initial payment ({PAYMENT_MODE_LABELS[bill.paymentMode]}
                  {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
                </span>
                <span>{formatPaise(initialReceivedPaise)}</span>
              </div>
            )}
            {settlements.map((pay) => (
              <div
                key={pay._id}
                className="flex justify-between text-secondary-foreground"
              >
                <span>
                  Due payment · {formatIstDateTime(pay.createdAt)} (
                  {PAYMENT_MODE_LABELS[pay.paymentMode]}
                  {pay.paymentRef ? ` · ${pay.paymentRef}` : ""})
                </span>
                <span>{formatPaise(pay.amountPaise)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-border pt-1.5 font-medium text-foreground">
              <span>Total received</span>
              <span>{formatPaise(bill.receivedPaise)}</span>
            </div>
          </>
        )}

        {bill.duePaise > 0 && (
          <div className="flex justify-between font-semibold text-warning">
            <span>Balance due</span>
            <span>{formatPaise(bill.duePaise)}</span>
          </div>
        )}
      </div>

      {(bill.homeCollector || bill.remarks) && (
        <div className="opd-print-avoid-break mt-4 space-y-1 border-t border-border pt-3 text-xs text-secondary-foreground">
          {bill.homeCollector && (
            <div>Home collector: {bill.homeCollector}</div>
          )}
          {bill.remarks && <div>Remarks: {bill.remarks}</div>}
        </div>
      )}
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl bg-stage">
          <DialogHeader className="opd-no-print flex-row flex-wrap items-center justify-between gap-3 border-b border-paper-border bg-background">
            <div className="flex flex-col gap-0.5">
              <DialogTitle>Receipt preview</DialogTitle>
              <DialogDescription className="opd-mono">
                {bill.billNo}
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <Checkbox
                  checked={hideDiscount}
                  onCheckedChange={(checked) => setHideDiscount(checked === true)}
                />
                Hide discount on copy
              </label>

              {hasPackages && (
                <ToggleGroup
                  type="single"
                  size="sm"
                  aria-label="Package print mode"
                  value={packagePrintMode}
                  onValueChange={(next) => {
                    if (next)
                      setPackagePrintMode(next as "summary" | "itemized");
                  }}
                >
                  <ToggleGroupItem value="summary">Summary</ToggleGroupItem>
                  <ToggleGroupItem value="itemized">Itemized</ToggleGroupItem>
                </ToggleGroup>
              )}

              <Button
                size="sm"
                disabled={paymentsLoading}
                onClick={() => window.print()}
              >
                <Printer className="size-3.5" strokeWidth={1.6} />
                {paymentsLoading ? "Loading..." : "Print"}
              </Button>
            </div>
          </DialogHeader>

          <DialogBody className="bg-stage p-6">
            <div className="opd-print-preview opd-paper-shadow mx-auto max-w-xl border border-paper-border bg-paper p-6 text-foreground">
              {sheetBody}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="opd-print-only opd-print-sheet bg-card text-foreground">
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}
