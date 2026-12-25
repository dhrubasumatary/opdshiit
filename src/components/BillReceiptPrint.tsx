import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
import { Printer } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  formatGenderShort,
  PAYMENT_MODE_LABELS,
  stripRoleSuffix,
  type PaymentModeValue,
} from "../../convex/lib/constants";
import { paiseToIndianWords } from "../lib/amountInWords";
import { formatIstDateTime, formatPaise } from "../lib/format";
import { useSession } from "../lib/session";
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

type PaperSize = "a5" | "thermal80" | "a4";

export function BillReceiptPrint({
  bill,
  initialHideDiscount,
  initialPackagePrintMode,
  open,
  onOpenChange,
}: {
  bill: (Doc<"bills"> & { createdByName?: string }) | null;
  initialHideDiscount?: boolean;
  initialPackagePrintMode?: "summary" | "itemized";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { canQuery } = useSession();
  const facility = useQuery(api.facility.get, open && canQuery ? {} : "skip");
  const duePayments = useQuery(
    api.collection.listDuePaymentsByBill,
    open && canQuery && bill ? { billId: bill._id } : "skip"
  );

  const [hideDiscount, setHideDiscount] = useState(false);
  const [packagePrintMode, setPackagePrintMode] = useState<
    "summary" | "itemized"
  >("summary");
  const [paperSize, setPaperSize] = useState<PaperSize>("a5");
  const [paperInitialized, setPaperInitialized] = useState(false);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const printButtonRef = useRef<HTMLButtonElement>(null);

  const billIdKey = bill?._id;
  const billDefaultHideDisc = bill?.hideDiscountOnPrint;
  const billDefaultPkgMode = bill?.packagePrintMode;

  useEffect(() => {
    if (billIdKey && open) {
      setHideDiscount(initialHideDiscount ?? billDefaultHideDisc ?? false);
      setPackagePrintMode(
        initialPackagePrintMode ?? billDefaultPkgMode ?? "summary"
      );
      setIsDuplicate(false);
    }
  }, [
    billIdKey,
    open,
    initialHideDiscount,
    initialPackagePrintMode,
    billDefaultHideDisc,
    billDefaultPkgMode,
  ]);

  useEffect(() => {
    if (open && facility && !paperInitialized) {
      setPaperSize(facility.defaultReceiptPaper);
      setPaperInitialized(true);
    }
    if (!open && paperInitialized) {
      setPaperInitialized(false);
    }
  }, [open, facility, paperInitialized]);

  if (!bill) return null;

  const isLoading = open && (duePayments === undefined || facility === undefined);
  const hasPackages = bill.items.some((item) => item.kind === "package");
  const totalLineDiscountPaise = bill.items.reduce(
    (sum, item) => sum + item.lineDiscountPaise,
    0
  );
  const hasBillLevelDiscount = bill.discountPaise > totalLineDiscountPaise;
  const showDiscountColumn = !hideDiscount && totalLineDiscountPaise > 0;
  const showDiscountRows = !hideDiscount && bill.discountPaise > 0;
  const suppressLineAmounts = hideDiscount && hasBillLevelDiscount;
  const showApprover =
    Boolean(facility?.showDiscountApproverOnPatientCopy) &&
    Boolean(bill.discountApprover);

  const settlements = duePayments ?? [];
  const settledDuePaise = settlements.reduce(
    (sum, p) => sum + p.amountPaise,
    0
  );
  const initialReceivedPaise = Math.max(0, bill.receivedPaise - settledDuePaise);
  const effectiveModes = (() => {
    const modeSet = new Set<PaymentModeValue>();
    if (settlements.length === 0) {
      if (bill.paymentLegs && bill.paymentLegs.length > 0) {
        for (const leg of bill.paymentLegs) modeSet.add(leg.mode);
      } else {
        modeSet.add(bill.paymentMode);
      }
    } else {
      if (initialReceivedPaise > 0) {
        if (bill.paymentLegs && bill.paymentLegs.length > 0) {
          for (const leg of bill.paymentLegs) modeSet.add(leg.mode);
        } else {
          modeSet.add(bill.paymentMode);
        }
      }
      for (const s of settlements) {
        if (s.paymentLegs && s.paymentLegs.length > 0) {
          for (const leg of s.paymentLegs) modeSet.add(leg.mode);
        } else {
          modeSet.add(s.paymentMode);
        }
      }
    }
    if (modeSet.size === 0) modeSet.add(bill.paymentMode);
    return Array.from(modeSet);
  })();
  const effectiveModeLabel =
    bill.receivedPaise === 0 && settlements.length === 0
      ? "Credit / Unpaid"
      : effectiveModes.map((m) => PAYMENT_MODE_LABELS[m]).join(" + ");
  const amountWords = paiseToIndianWords(bill.netPaise);
  const cashierName = stripRoleSuffix(bill.createdByName ?? "Front Desk");

  const previewClass =
    paperSize === "thermal80"
      ? "opd-doc-receipt-thermal80"
      : paperSize === "a4"
        ? "opd-doc-receipt-a4"
        : "opd-doc-receipt-a5";

  const printPageClass =
    paperSize === "thermal80"
      ? "opd-print-receipt-80mm"
      : paperSize === "a4"
        ? "opd-print-receipt-a4"
        : "opd-print-receipt-a5";

  const sheetBody =
    paperSize === "thermal80" ? (
      <div>
        <div className="text-center">
          <div className="text-sm font-bold text-foreground">
            {facility?.hospitalName ?? "Demo Diagnostic Centre"}
          </div>
          {facility && (
            <>
              <div className="text-xs text-foreground">
                {[...facility.addressLines, facility.cityStatePin]
                  .filter(Boolean)
                  .join(", ")}
              </div>
              <div className="text-xs tabular-nums">Ph: {facility.phone}</div>
              {facility.gstin && (
                <div className="text-xs">GSTIN: {facility.gstin}</div>
              )}
            </>
          )}
          <div className="mt-1 text-xs font-bold uppercase tracking-wider">
            OPD Receipt (Patient Copy)
          </div>
        </div>

        <div className="opd-doc-thermal-rule" />

        {bill.status === "cancelled" && (
          <>
            <div className="border border-foreground px-2 py-1 text-center text-xs font-bold">
              CANCELLED
              {bill.cancelledAt
                ? ` · ${formatIstDateTime(bill.cancelledAt)}`
                : ""}
            </div>
            <div className="opd-doc-thermal-rule" />
          </>
        )}

        <div className="space-y-0.5 text-xs tabular-nums">
          <div className="flex flex-wrap justify-between gap-x-2">
            <span className="whitespace-nowrap">Bill: {bill.billNo}</span>
            <span className="whitespace-nowrap">
              {formatIstDateTime(bill.createdAt)}
            </span>
          </div>
          {bill.labNo && <div className="whitespace-nowrap">Lab No: {bill.labNo}</div>}
          <div className="font-semibold">{bill.patientSnapshot.fullName}</div>
          <div>
            {bill.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(bill.patientSnapshot.gender)} ·{" "}
            {bill.patientSnapshot.uhid}
          </div>
          <div>Ph: {bill.patientSnapshot.mobile}</div>
        </div>

        <div className="opd-doc-thermal-rule" />

        <div className="space-y-1.5 text-xs">
          {bill.items.map((item, idx) => (
            <div key={`${item.code}-${idx}`} className="space-y-0.5">
              <div className="font-medium">
                {idx + 1}. {item.name}
              </div>
              <div className="flex justify-between tabular-nums">
                <span>
                  {suppressLineAmounts
                    ? `Qty ${item.quantity}`
                    : `${item.quantity} × ${formatPaise(item.unitPricePaise)}`}
                </span>
                <span className="font-semibold">
                  {suppressLineAmounts
                    ? "Incl."
                    : formatPaise(
                        hideDiscount ? item.lineNetPaise : item.lineGrossPaise
                      )}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="opd-doc-thermal-rule" />

        <div className="space-y-0.5 text-xs tabular-nums">
          {showDiscountRows && (
            <>
              <div className="flex justify-between">
                <span>Gross</span>
                <span>{formatPaise(bill.grossPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Discount</span>
                <span>−{formatPaise(bill.discountPaise)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between text-sm font-bold">
            <span>NET PAYABLE</span>
            <span>{formatPaise(bill.netPaise)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Received ({effectiveModeLabel})</span>
            <span className="whitespace-nowrap">
              {formatPaise(bill.receivedPaise)}
            </span>
          </div>
          {bill.duePaise > 0 && (
            <div className="flex justify-between font-bold">
              <span>BALANCE DUE</span>
              <span>{formatPaise(bill.duePaise)}</span>
            </div>
          )}
        </div>

        <div className="mt-2 text-xs italic">{amountWords}</div>

        <div className="opd-doc-thermal-rule" />
        <div className="space-y-0.5 text-center text-xs">
          <div>
            <span className="opd-doc-stamp">
              {bill.status === "cancelled"
                ? "CANCELLED"
                : bill.duePaise > 0
                  ? "BALANCE DUE"
                  : "PAID IN FULL"}
            </span>
          </div>
          <div className="pt-1">Cashier: {cashierName}</div>
          {facility?.receiptFooterNote && (
            <div className="text-secondary-foreground">
              {facility.receiptFooterNote}
            </div>
          )}
        </div>
      </div>
    ) : (
      <div>
        {/* A5 / A4 Header */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-foreground pb-2.5">
          <div className="flex items-start gap-2.5">
            {facility?.logoUrl && (
              <img
                src={facility.logoUrl}
                alt=""
                className="max-h-12 max-w-14 shrink-0 object-contain"
              />
            )}
            <div>
              <div className="text-base font-bold tracking-tight text-foreground">
                {facility?.hospitalName ?? "Demo Diagnostic Centre"}
              </div>
              {facility && (
                <>
                  <div className="text-xs text-secondary-foreground">
                    {[...facility.addressLines, facility.cityStatePin]
                      .filter(Boolean)
                      .join(", ")}
                  </div>
                  <div className="text-xs text-secondary-foreground tabular-nums">
                    {[
                      `Ph: ${facility.phone}`,
                      facility.registrationNo
                        ? `Reg: ${facility.registrationNo}`
                        : null,
                      facility.gstin ? `GSTIN: ${facility.gstin}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right text-xs tabular-nums">
            <div className="font-bold uppercase tracking-wider text-foreground">
              OPD Receipt
            </div>
            <div className="text-secondary-foreground">
              {isDuplicate ? "Duplicate" : "Original"} · Patient Copy
            </div>
            <div className="mt-1 font-semibold text-foreground">
              {bill.billNo}
            </div>
            {bill.labNo && (
              <div className="text-secondary-foreground">
                Lab No: {bill.labNo}
              </div>
            )}
            <div className="text-secondary-foreground">
              {formatIstDateTime(bill.createdAt)}
            </div>
          </div>
        </div>

        {bill.status === "cancelled" && (
          <div className="mt-3 border-2 border-foreground px-3 py-1.5 text-xs font-bold uppercase tracking-wide">
            CANCELLED
            {bill.cancelledAt
              ? ` (${formatIstDateTime(bill.cancelledAt)})`
              : ""}
            {bill.cancelReason ? ` — ${bill.cancelReason}` : ""}
          </div>
        )}

        {/* Fixed-label 2-column Patient Strip */}
        <div className="opd-doc-meta-grid mt-3">
          <div className="space-y-0.5">
            <ReceiptMeta label="Patient" value={bill.patientSnapshot.fullName} bold />
            <ReceiptMeta
              label="Age / Sex"
              value={`${bill.patientSnapshot.ageLabel} / ${formatGenderShort(bill.patientSnapshot.gender)}`}
            />
            <ReceiptMeta label="Mobile" value={bill.patientSnapshot.mobile} />
          </div>
          <div className="space-y-0.5">
            <ReceiptMeta label="UHID" value={bill.patientSnapshot.uhid} />
            <ReceiptMeta label="Cashier" value={cashierName} />
            <ReceiptMeta label="Pay Mode" value={effectiveModeLabel} />
          </div>
        </div>

        {/* 6-column Item Table */}
        <div className="mt-3">
          <Table className="text-xs">
            <TableHeader className="bg-muted">
              <TableRow className="border-y border-foreground hover:bg-transparent">
                <TableHead className="h-8 w-10 px-2">S.No</TableHead>
                <TableHead className="h-8 px-2">Service / Package</TableHead>
                <TableHead className="h-8 w-12 px-2 text-right">Qty</TableHead>
                {!suppressLineAmounts && !(hideDiscount && totalLineDiscountPaise > 0) && (
                  <TableHead className="h-8 w-20 px-2 text-right">Rate</TableHead>
                )}
                {showDiscountColumn && (
                  <TableHead className="h-8 w-20 px-2 text-right">Disc</TableHead>
                )}
                <TableHead className="h-8 w-24 px-2 text-right">
                  Amount
                </TableHead>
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
                    className="border-b border-border hover:bg-transparent"
                  >
                    <TableCell className="px-2 py-2 align-top tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="px-2 py-2 align-top">
                      <div className="font-medium text-foreground">
                        {item.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.code}
                      </div>
                      {item.kind === "package" &&
                        packagePrintMode === "itemized" &&
                        item.includedServices &&
                        item.includedServices.length > 0 && (
                          <ul className="mt-1 space-y-0.5 pl-3 text-xs text-secondary-foreground">
                            {item.includedServices.map((svc) => (
                              <li key={svc.code}>
                                · {svc.name}
                                {svc.name
                                  .toUpperCase()
                                  .includes(`(${svc.code.toUpperCase()})`)
                                  ? ""
                                  : ` (${svc.code})`}
                              </li>
                            ))}
                          </ul>
                        )}
                    </TableCell>
                    <TableCell className="px-2 py-2 text-right align-top tabular-nums">
                      {item.quantity}
                    </TableCell>
                    {!suppressLineAmounts && !(hideDiscount && totalLineDiscountPaise > 0) && (
                      <TableCell className="whitespace-nowrap px-2 py-2 text-right align-top tabular-nums">
                        {formatPaise(item.unitPricePaise)}
                      </TableCell>
                    )}
                    {showDiscountColumn && (
                      <TableCell className="whitespace-nowrap px-2 py-2 text-right align-top tabular-nums">
                        {item.lineDiscountPaise > 0
                          ? `−${formatPaise(item.lineDiscountPaise)}`
                          : "—"}
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap px-2 py-2 text-right align-top font-medium tabular-nums">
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
          <p className="mt-1.5 text-xs text-muted-foreground">
            Consolidated package / bill pricing shown in Net Payable below.
          </p>
        )}

        {/* Totals + Stamp */}
        <div className="opd-print-avoid-break opd-print-receipt-cols mt-4 grid grid-cols-1 gap-4 border-t border-foreground pt-3 sm:grid-cols-2">
          <div className="space-y-2 text-xs">
            <div>
              <span className="font-semibold text-foreground">
                Amount in words:{" "}
              </span>
              <span className="italic text-secondary-foreground">
                {amountWords}
              </span>
            </div>
            {(bill.homeCollector || bill.remarks) && (
              <div className="space-y-0.5 text-secondary-foreground">
                {bill.homeCollector && (
                  <div>Home collector: {bill.homeCollector}</div>
                )}
                {bill.remarks && <div>Remarks: {bill.remarks}</div>}
              </div>
            )}
            <div className="pt-1">
              <span className="opd-doc-stamp">
                {bill.status === "cancelled"
                  ? "CANCELLED"
                  : bill.duePaise > 0
                    ? "BALANCE DUE"
                    : "PAID IN FULL"}
              </span>
            </div>
          </div>

          <div className="space-y-1 text-xs tabular-nums">
            {showDiscountRows && (
              <>
                <div className="flex justify-between text-secondary-foreground">
                  <span>Gross Amount</span>
                  <span>{formatPaise(bill.grossPaise)}</span>
                </div>
                <div className="flex justify-between text-secondary-foreground">
                  <span>
                    Discount
                    {bill.discountCategory ? ` (${bill.discountCategory})` : ""}
                    {showApprover ? ` · ${bill.discountApprover}` : ""}
                  </span>
                  <span>−{formatPaise(bill.discountPaise)}</span>
                </div>
              </>
            )}

            <div className="flex justify-between border-y border-foreground py-1 text-sm font-bold text-foreground">
              <span>Net Payable</span>
              <span>{formatPaise(bill.netPaise)}</span>
            </div>

            {duePayments === undefined ? (
              <div className="text-muted-foreground">Loading payments...</div>
            ) : settlements.length === 0 ? (
              bill.paymentLegs && bill.paymentLegs.length > 0 ? (
                <>
                  {bill.paymentLegs.map((leg, i) => (
                    <div
                      key={`${leg.mode}-${i}`}
                      className="flex justify-between text-secondary-foreground"
                    >
                      <span>
                        Received ({PAYMENT_MODE_LABELS[leg.mode]}
                        {leg.ref ? ` · ${leg.ref}` : ""})
                      </span>
                      <span>{formatPaise(leg.amountPaise)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-border pt-1 font-semibold text-foreground">
                    <span>Total Received</span>
                    <span>{formatPaise(bill.receivedPaise)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-secondary-foreground">
                  <span>
                    Received ({PAYMENT_MODE_LABELS[bill.paymentMode]}
                    {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
                  </span>
                  <span>{formatPaise(bill.receivedPaise)}</span>
                </div>
              )
            ) : (
              <>
                {initialReceivedPaise > 0 &&
                  (bill.paymentLegs && bill.paymentLegs.length > 0 ? (
                    bill.paymentLegs.map((leg, i) => (
                      <div
                        key={`init-${leg.mode}-${i}`}
                        className="flex justify-between text-secondary-foreground"
                      >
                        <span>
                          Initial ({PAYMENT_MODE_LABELS[leg.mode]}
                          {leg.ref ? ` · ${leg.ref}` : ""})
                        </span>
                        <span>{formatPaise(leg.amountPaise)}</span>
                      </div>
                    ))
                  ) : (
                    <div className="flex justify-between text-secondary-foreground">
                      <span>
                        Initial ({PAYMENT_MODE_LABELS[bill.paymentMode]}
                        {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
                      </span>
                      <span>{formatPaise(initialReceivedPaise)}</span>
                    </div>
                  ))}
                {settlements.map((pay) => {
                  const legLabel =
                    pay.paymentLegs && pay.paymentLegs.length > 0
                      ? pay.paymentLegs
                          .map((l) => PAYMENT_MODE_LABELS[l.mode])
                          .join(" + ")
                      : PAYMENT_MODE_LABELS[pay.paymentMode];
                  return (
                    <div
                      key={pay._id}
                      className="flex justify-between gap-2 text-secondary-foreground"
                    >
                      <span>
                        Due paid {formatIstDateTime(pay.createdAt)} ({legLabel})
                      </span>
                      <span>{formatPaise(pay.amountPaise)}</span>
                    </div>
                  );
                })}
                <div className="flex justify-between border-t border-border pt-1 font-semibold text-foreground">
                  <span>Total Received</span>
                  <span>{formatPaise(bill.receivedPaise)}</span>
                </div>
              </>
            )}

            {bill.duePaise > 0 && (
              <div className="flex justify-between border border-foreground px-2 py-1 font-bold text-foreground">
                <span>Balance Due</span>
                <span>{formatPaise(bill.duePaise)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Sign-off & Footer */}
        <div className="opd-print-avoid-break mt-6 flex items-end justify-between border-t border-border pt-2 text-xs text-secondary-foreground">
          <div className="max-w-xs">{facility?.receiptFooterNote}</div>
          <div className="shrink-0 text-right">
            <div className="h-10" />
            <div className="border-t border-foreground pt-1 font-medium text-foreground">
              Authorised Signatory ({cashierName})
            </div>
          </div>
        </div>
      </div>
    );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-w-4xl bg-stage"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            printButtonRef.current?.focus();
          }}
        >
          <DialogHeader className="opd-no-print flex-row flex-wrap items-center justify-between gap-3 border-b border-paper-border bg-background">
            <div className="flex flex-col gap-0.5">
              <DialogTitle>Receipt preview</DialogTitle>
              <DialogDescription>{bill.billNo}</DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Receipt paper size"
                value={paperSize}
                onValueChange={(next) => {
                  if (next) setPaperSize(next as PaperSize);
                }}
              >
                <ToggleGroupItem value="a5">A5</ToggleGroupItem>
                <ToggleGroupItem value="thermal80">80mm</ToggleGroupItem>
                <ToggleGroupItem value="a4">A4</ToggleGroupItem>
              </ToggleGroup>

              {bill.discountPaise > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <Checkbox
                    checked={hideDiscount}
                    onCheckedChange={(checked) => setHideDiscount(checked === true)}
                  />
                  Hide discount
                </label>
              )}

              {hasPackages && paperSize !== "thermal80" && (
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

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <Checkbox
                  checked={isDuplicate}
                  onCheckedChange={(checked) => setIsDuplicate(checked === true)}
                />
                Duplicate copy
              </label>

              <Button
                ref={printButtonRef}
                size="sm"
                disabled={isLoading}
                onClick={() => window.print()}
              >
                <Printer className="size-3.5" strokeWidth={1.6} />
                {isLoading ? "Loading..." : "Print"}
              </Button>
            </div>
          </DialogHeader>

          <DialogBody className="opd-stage-desk p-3 sm:p-6">
            <div
              className={`${previewClass} opd-paper-shadow overflow-x-auto border border-paper-border`}
            >
              {sheetBody}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className={`opd-print-only opd-print-sheet ${printPageClass}`}>
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}

function ReceiptMeta({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className="opd-doc-meta-row">
      <span className="opd-doc-meta-label">{label}</span>
      <span className={bold ? "font-semibold text-foreground" : "text-foreground"}>
        {value}
      </span>
    </div>
  );
}
