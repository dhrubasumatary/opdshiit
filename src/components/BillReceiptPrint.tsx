import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";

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
      <div className="flex items-start justify-between gap-4 border-b border-[#DCE2E6] pb-4">
        <div>
          <h2 className="text-[18px] leading-6 font-semibold">OPD Desk</h2>
          <p className="text-[13px] text-[#43535B]">
            Outpatient billing receipt (prototype)
          </p>
        </div>
        <div className="text-right text-[13px] tabular-nums">
          <div className="font-semibold text-[#111C21]">{bill.billNo}</div>
          {bill.labNo && (
            <div className="text-[#43535B]">Lab No: {bill.labNo}</div>
          )}
          <div className="text-[#64747C]">{formatIstDateTime(bill.createdAt)}</div>
        </div>
      </div>

      {bill.status === "cancelled" && (
        <div className="mt-4 rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[13px] font-medium text-[#B42318]">
          CANCELLED — {bill.cancelReason}
        </div>
      )}

      <div className="opd-print-avoid-break grid grid-cols-2 gap-x-6 gap-y-1.5 border-b border-[#DCE2E6] py-4 text-[14px]">
        <div>
          <span className="text-[#64747C]">Patient: </span>
          <span className="font-medium">{bill.patientSnapshot.fullName}</span>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-[#64747C]">UHID: </span>
          <span>{bill.patientSnapshot.uhid}</span>
        </div>
        <div className="tabular-nums">
          <span className="text-[#64747C]">Age / Sex: </span>
          <span>
            {bill.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(bill.patientSnapshot.gender)}
          </span>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-[#64747C]">Mobile: </span>
          <span>{bill.patientSnapshot.mobile}</span>
        </div>
      </div>

      <table className="mt-4 w-full border-collapse text-[14px]">
        <thead>
          <tr className="border-b border-[#DCE2E6] text-[12px] font-medium text-[#64747C]">
            <th className="py-2 text-left">Item</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#DCE2E6]">
          {bill.items.map((item, idx) => {
            const displayAmount = hideDiscount
              ? item.lineNetPaise
              : item.lineGrossPaise;
            return (
              <tr key={`${item.code}-${idx}`}>
                <td className="py-2.5 pr-4 align-top">
                  <div className="font-medium text-[#111C21]">{item.name}</div>
                  <div className="text-[12px] text-[#64747C]">{item.code}</div>
                  {item.kind === "package" &&
                    packagePrintMode === "itemized" &&
                    item.includedServices &&
                    item.includedServices.length > 0 && (
                      <ul className="mt-1 space-y-0.5 pl-3 text-[12px] text-[#43535B]">
                        {item.includedServices.map((svc) => (
                          <li key={svc.code}>
                            · {svc.name} ({svc.code})
                          </li>
                        ))}
                      </ul>
                    )}
                </td>
                <td className="py-2.5 text-right align-top tabular-nums text-[#111C21]">
                  {item.quantity}
                </td>
                <td className="py-2.5 text-right align-top tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                  {formatPaise(displayAmount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="opd-print-avoid-break mt-4 border-t border-[#DCE2E6] pt-3 space-y-1.5 text-[14px] tabular-nums">
        {showDiscountRows && (
          <>
            <div className="flex justify-between text-[#43535B]">
              <span>Gross</span>
              <span>{formatPaise(bill.grossPaise)}</span>
            </div>
            <div className="flex justify-between text-[#43535B]">
              <span>
                Discount
                {bill.discountCategory ? ` (${bill.discountCategory})` : ""}
                {bill.discountApprover ? ` — approved by ${bill.discountApprover}` : ""}
              </span>
              <span>−{formatPaise(bill.discountPaise)}</span>
            </div>
          </>
        )}

        <div className="flex justify-between text-[16px] font-semibold text-[#111C21] pt-1">
          <span>Total</span>
          <span>{formatPaise(bill.netPaise)}</span>
        </div>

        {settlements.length === 0 ? (
          <div className="flex justify-between text-[#43535B]">
            <span>
              Received ({PAYMENT_MODE_LABELS[bill.paymentMode]}
              {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
            </span>
            <span>{formatPaise(bill.receivedPaise)}</span>
          </div>
        ) : (
          <>
            {initialReceivedPaise > 0 && (
              <div className="flex justify-between text-[#43535B]">
                <span>
                  Initial payment ({PAYMENT_MODE_LABELS[bill.paymentMode]}
                  {bill.paymentRef ? ` · ${bill.paymentRef}` : ""})
                </span>
                <span>{formatPaise(initialReceivedPaise)}</span>
              </div>
            )}
            {settlements.map((pay) => (
              <div key={pay._id} className="flex justify-between text-[#43535B]">
                <span>
                  Due payment · {formatIstDateTime(pay.createdAt)} (
                  {PAYMENT_MODE_LABELS[pay.paymentMode]}
                  {pay.paymentRef ? ` · ${pay.paymentRef}` : ""})
                </span>
                <span>{formatPaise(pay.amountPaise)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-[#DCE2E6] pt-1.5 font-medium text-[#111C21]">
              <span>Total received</span>
              <span>{formatPaise(bill.receivedPaise)}</span>
            </div>
          </>
        )}

        {bill.duePaise > 0 && (
          <div className="flex justify-between font-medium text-[#9A3D08]">
            <span>Balance due</span>
            <span>{formatPaise(bill.duePaise)}</span>
          </div>
        )}
      </div>

      {(bill.homeCollector || bill.remarks) && (
        <div className="opd-print-avoid-break mt-4 border-t border-[#DCE2E6] pt-3 text-[13px] text-[#43535B] space-y-1">
          {bill.homeCollector && <div>Home collector: {bill.homeCollector}</div>}
          {bill.remarks && <div>Remarks: {bill.remarks}</div>}
        </div>
      )}
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[680px] p-0 gap-0 overflow-hidden">
          <div className="opd-no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE2E6] bg-[#F7F9FA] px-5 py-3 pr-12">
            <DialogHeader className="p-0 pr-0">
              <DialogTitle className="text-[15px]">Receipt preview</DialogTitle>
              <DialogDescription className="text-[13px] tabular-nums">
                {bill.billNo}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[13px] text-[#111C21] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideDiscount}
                  onChange={(e) => setHideDiscount(e.target.checked)}
                  className="size-4 accent-[#0B5D6B]"
                />
                Print no disc
              </label>

              {hasPackages && (
                <Select
                  value={packagePrintMode}
                  onValueChange={(value) =>
                    setPackagePrintMode(value as "summary" | "itemized")
                  }
                >
                  <SelectTrigger className="h-8 w-[124px] text-[13px]" aria-label="Package print mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="summary">Summary</SelectItem>
                    <SelectItem value="itemized">Itemized</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <Button size="sm" onClick={() => window.print()}>
                Print
              </Button>
            </div>
          </div>

          <div className="opd-print-preview max-h-[75vh] overflow-y-auto bg-white p-6 text-[#111C21]">
            {sheetBody}
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="opd-print-only opd-print-sheet bg-white text-[#111C21]">
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}
