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
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { SegmentedControl } from "./ui/segmented-control";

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
  const [packagePrintMode, setPackagePrintMode] = useState<"summary" | "itemized">(
    "summary"
  );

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

  const hasPackages = bill.items.some((item) => item.kind === "package");
  const showDiscountRows = !hideDiscount && bill.discountPaise > 0;
  const settlements = duePayments ?? [];
  const settledDuePaise = settlements.reduce((sum, p) => sum + p.amountPaise, 0);
  const initialReceivedPaise = Math.max(0, bill.receivedPaise - settledDuePaise);

  const sheetBody = (
    <>
      <div className="flex items-start justify-between gap-4 border-b border-[#E8E5DF] pb-4">
        <div>
          <h2 className="text-[18px] leading-6 font-semibold tracking-tight text-[#1C1917]">
            OPD Desk
          </h2>
          <p className="text-[12px] text-[#57534E]">
            Outpatient Billing Receipt
          </p>
        </div>
        <div className="text-right text-[12px] tabular-nums">
          <div className="opd-mono font-medium text-[#1C1917]">{bill.billNo}</div>
          {bill.labNo && (
            <div className="opd-mono text-[#57534E]">Lab No: {bill.labNo}</div>
          )}
          <div className="text-[#6B655E]">{formatIstDateTime(bill.createdAt)}</div>
        </div>
      </div>

      {bill.status === "cancelled" && (
        <div className="mt-4 rounded-[5px] border border-[#E8C5C3] bg-[#FAEDEC] px-3 py-2 text-[13px] font-medium text-[#8E2420]">
          CANCELLED — {bill.cancelReason}
        </div>
      )}

      <div className="opd-print-avoid-break grid grid-cols-2 gap-x-6 gap-y-1.5 border-b border-[#E8E5DF] py-4 text-[13px]">
        <div>
          <span className="text-[#6B655E]">Patient: </span>
          <span className="font-medium text-[#1C1917]">
            {bill.patientSnapshot.fullName}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[#6B655E]">UHID: </span>
          <span className="opd-mono text-[12px] text-[#1C1917]">
            {bill.patientSnapshot.uhid}
          </span>
        </div>
        <div className="tabular-nums">
          <span className="text-[#6B655E]">Age / Sex: </span>
          <span className="text-[#1C1917]">
            {bill.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(bill.patientSnapshot.gender)}
          </span>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-[#6B655E]">Mobile: </span>
          <span className="text-[#1C1917]">{bill.patientSnapshot.mobile}</span>
        </div>
      </div>

      <table className="mt-4 w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-[#E8E5DF] text-[12px] font-medium text-[#57534E]">
            <th className="py-2 text-left">Item</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8E5DF]">
          {bill.items.map((item, idx) => {
            const displayAmount = hideDiscount
              ? item.lineNetPaise
              : item.lineGrossPaise;
            return (
              <tr key={`${item.code}-${idx}`}>
                <td className="py-2.5 pr-4 align-top">
                  <div className="font-medium text-[#1C1917]">{item.name}</div>
                  <div className="opd-mono text-[11px] text-[#6B655E]">
                    {item.code}
                  </div>
                  {item.kind === "package" &&
                    packagePrintMode === "itemized" &&
                    item.includedServices &&
                    item.includedServices.length > 0 && (
                      <ul className="mt-1 space-y-0.5 pl-3 text-[12px] text-[#57534E]">
                        {item.includedServices.map((svc) => (
                          <li key={svc.code}>
                            · {svc.name} ({svc.code})
                          </li>
                        ))}
                      </ul>
                    )}
                </td>
                <td className="py-2.5 text-right align-top tabular-nums text-[#1C1917]">
                  {item.quantity}
                </td>
                <td className="py-2.5 text-right align-top tabular-nums font-medium text-[#1C1917] whitespace-nowrap">
                  {formatPaise(displayAmount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="opd-print-avoid-break mt-4 space-y-1.5 border-t border-[#E8E5DF] pt-3 text-[13px] tabular-nums">
        {showDiscountRows && (
          <>
            <div className="flex justify-between text-[#57534E]">
              <span>Gross</span>
              <span>{formatPaise(bill.grossPaise)}</span>
            </div>
            <div className="flex justify-between text-[#57534E]">
              <span>
                Discount
                {bill.discountCategory ? ` (${bill.discountCategory})` : ""}
                {bill.discountApprover ? ` — approved by ${bill.discountApprover}` : ""}
              </span>
              <span>−{formatPaise(bill.discountPaise)}</span>
            </div>
          </>
        )}

        <div className="flex justify-between pt-1 text-[16px] font-semibold text-[#1C1917]">
          <span>Total</span>
          <span>{formatPaise(bill.netPaise)}</span>
        </div>

        {settlements.length === 0 ? (
          <div className="flex justify-between text-[#57534E]">
            <span>
              Received ({PAYMENT_MODE_LABELS[bill.paymentMode]}
              {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
            </span>
            <span>{formatPaise(bill.receivedPaise)}</span>
          </div>
        ) : (
          <>
            {initialReceivedPaise > 0 && (
              <div className="flex justify-between text-[#57534E]">
                <span>
                  Initial payment ({PAYMENT_MODE_LABELS[bill.paymentMode]}
                  {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
                </span>
                <span>{formatPaise(initialReceivedPaise)}</span>
              </div>
            )}
            {settlements.map((pay) => (
              <div key={pay._id} className="flex justify-between text-[#57534E]">
                <span>
                  Due payment · {formatIstDateTime(pay.createdAt)} (
                  {PAYMENT_MODE_LABELS[pay.paymentMode]}
                  {pay.paymentRef ? ` · ${pay.paymentRef}` : ""})
                </span>
                <span>{formatPaise(pay.amountPaise)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-[#E8E5DF] pt-1.5 font-medium text-[#1C1917]">
              <span>Total received</span>
              <span>{formatPaise(bill.receivedPaise)}</span>
            </div>
          </>
        )}

        {bill.duePaise > 0 && (
          <div className="flex justify-between font-medium text-[#7C4A03]">
            <span>Balance due</span>
            <span>{formatPaise(bill.duePaise)}</span>
          </div>
        )}
      </div>

      {(bill.homeCollector || bill.remarks) && (
        <div className="opd-print-avoid-break mt-4 space-y-1 border-t border-[#E8E5DF] pt-3 text-[12px] text-[#57534E]">
          {bill.homeCollector && <div>Home collector: {bill.homeCollector}</div>}
          {bill.remarks && <div>Remarks: {bill.remarks}</div>}
        </div>
      )}
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[740px] gap-0 overflow-hidden bg-[#ECEAE3] p-0">
          <div className="opd-no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#DDDAD0] bg-[#F8F7F4] px-5 py-3 pr-12">
            <DialogHeader className="p-0 pr-0">
              <DialogTitle className="text-[15px]">Receipt preview</DialogTitle>
              <DialogDescription className="opd-mono text-[12px]">
                {bill.billNo}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[13px] text-[#1C1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideDiscount}
                  onChange={(e) => setHideDiscount(e.target.checked)}
                  className="size-4 accent-[#1F5C58]"
                />
                Print no disc
              </label>

              {hasPackages && (
                <SegmentedControl
                  ariaLabel="Package print mode"
                  size="sm"
                  value={packagePrintMode}
                  onChange={setPackagePrintMode}
                  options={[
                    { value: "summary", label: "Summary" },
                    { value: "itemized", label: "Itemized" },
                  ]}
                />
              )}

              <Button size="sm" onClick={() => window.print()}>
                <Printer className="size-3.5" strokeWidth={1.6} />
                Print
              </Button>
            </div>
          </div>

          <div className="max-h-[76vh] overflow-y-auto bg-[#ECEAE3] p-6 sm:p-8">
            <div className="opd-print-preview opd-paper-shadow mx-auto max-w-[600px] border border-[#DDDAD0] bg-[#FAF8F4] p-7 text-[#1C1917]">
              {sheetBody}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="opd-print-only opd-print-sheet bg-white text-[#1C1917]">
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}
