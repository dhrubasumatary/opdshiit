import { Minus, Plus, X } from "lucide-react";
import {
  paiseToRupeesInput,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  type PaymentModeValue,
} from "../../../convex/lib/constants";
import { formatPaise } from "../../lib/format";
import { RupeeDisplay } from "../RupeeDisplay";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Label } from "../ui/label";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import type { DraftBillLine } from "./types";

export function BillLedgerPane({
  lines,
  setLines,
  setLineQuantity,
  discountOpen,
  setDiscountOpen,
  discountInput,
  setDiscountInput,
  discountCategory,
  setDiscountCategory,
  discountApprover,
  setDiscountApprover,
  remarksOpen,
  setRemarksOpen,
  remarks,
  setRemarks,
  homeCollector,
  setHomeCollector,
  hideDiscountOnPrint,
  setHideDiscountOnPrint,
  packagePrintMode,
  setPackagePrintMode,
  paymentMode,
  setPaymentMode,
  paymentRef,
  setPaymentRef,
  receivedInput,
  setReceivedInput,
  setReceivedEdited,
  netPaise,
  duePaise,
  error,
  submitting,
  isOffline,
  onSaveAndPrint,
}: {
  lines: DraftBillLine[];
  setLines: (lines: DraftBillLine[]) => void;
  setLineQuantity: (key: string, nextQty: number) => void;
  discountOpen: boolean;
  setDiscountOpen: (updater: (v: boolean) => boolean) => void;
  discountInput: string;
  setDiscountInput: (value: string) => void;
  discountCategory: string;
  setDiscountCategory: (value: string) => void;
  discountApprover: string;
  setDiscountApprover: (value: string) => void;
  remarksOpen: boolean;
  setRemarksOpen: (updater: (v: boolean) => boolean) => void;
  remarks: string;
  setRemarks: (value: string) => void;
  homeCollector: string;
  setHomeCollector: (value: string) => void;
  hideDiscountOnPrint: boolean;
  setHideDiscountOnPrint: (value: boolean) => void;
  packagePrintMode: "summary" | "itemized";
  setPackagePrintMode: (value: "summary" | "itemized") => void;
  paymentMode: PaymentModeValue;
  setPaymentMode: (value: PaymentModeValue) => void;
  paymentRef: string;
  setPaymentRef: (value: string) => void;
  receivedInput: string;
  setReceivedInput: (value: string) => void;
  setReceivedEdited: (edited: boolean) => void;
  netPaise: number;
  duePaise: number;
  error: string | null;
  submitting: boolean;
  isOffline: boolean;
  onSaveAndPrint: () => void;
}) {
  return (
    <aside className="flex min-h-0 flex-col border-t border-border bg-ledger lg:overflow-hidden lg:border-t-0 lg:border-l">
      <div className="flex min-h-14 shrink-0 items-center justify-between border-b border-border px-5 py-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Bill ledger</h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {lines.length} item{lines.length === 1 ? "" : "s"}
          </p>
        </div>
        {lines.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setLines([])}
          >
            Clear
          </Button>
        )}
      </div>

      {/* Single scroll container only at lg: so mobile never triple-scrolls */}
      <div className="flex-1 px-5 py-4 lg:min-h-0 lg:overflow-y-auto">
        {lines.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">
            Click a quick-pick tile or search a test to add lines.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {lines.map((line) => (
              <div key={line.key} className="space-y-1.5 py-3 first:pt-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {line.name}
                    </div>
                    <div className="opd-mono text-xs text-muted-foreground">
                      {line.code}
                      {line.kind === "package" ? " · PKG" : ""}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${line.name}`}
                    disabled={submitting || isOffline}
                    onClick={() => setLineQuantity(line.key, 0)}
                    className="size-7 text-muted-foreground hover:text-destructive-text"
                  >
                    <X className="size-3.5" strokeWidth={1.6} />
                  </Button>
                </div>

                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center rounded-md border border-border bg-card">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Decrease quantity for ${line.name}`}
                      disabled={submitting || isOffline}
                      onClick={() => setLineQuantity(line.key, line.quantity - 1)}
                      className="size-7 rounded-r-none"
                    >
                      <Minus className="size-3.5" strokeWidth={1.6} />
                    </Button>
                    <span className="w-8 text-center text-xs font-medium text-foreground tabular-nums">
                      {line.quantity}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Increase quantity for ${line.name}`}
                      disabled={submitting || isOffline}
                      onClick={() => setLineQuantity(line.key, line.quantity + 1)}
                      className="size-7 rounded-l-none"
                    >
                      <Plus className="size-3.5" strokeWidth={1.6} />
                    </Button>
                  </div>
                  <span className="text-sm font-medium text-foreground tabular-nums">
                    {formatPaise(line.unitPricePaise * line.quantity)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => setDiscountOpen((v) => !v)}
            >
              {discountOpen ? "− Hide discount" : "+ Add discount"}
            </Button>
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => setRemarksOpen((v) => !v)}
            >
              {remarksOpen ? "− Hide note" : "+ Note / home collection"}
            </Button>
          </div>

          {discountOpen && (
            <div className="space-y-2.5 rounded-lg border border-border bg-card p-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="bill-discount">Discount (₹)</Label>
                  <Input
                    id="bill-discount"
                    type="text"
                    inputMode="decimal"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0"
                    className="h-8 text-right text-sm tabular-nums"
                    disabled={submitting || isOffline}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bill-discount-cat">Category</Label>
                  <Input
                    id="bill-discount-cat"
                    value={discountCategory}
                    onChange={(e) => setDiscountCategory(e.target.value)}
                    placeholder="Senior / Staff"
                    className="h-8 text-sm"
                    disabled={submitting || isOffline}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="bill-discount-approver">Approver</Label>
                <Input
                  id="bill-discount-approver"
                  value={discountApprover}
                  onChange={(e) => setDiscountApprover(e.target.value)}
                  placeholder="Required if discounted"
                  className="h-8 text-sm"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>
          )}

          {remarksOpen && (
            <div className="space-y-2.5 rounded-lg border border-border bg-card p-3">
              <div className="space-y-1">
                <Label htmlFor="bill-collector">Home collector</Label>
                <Input
                  id="bill-collector"
                  value={homeCollector}
                  onChange={(e) => setHomeCollector(e.target.value)}
                  className="h-8 text-sm"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bill-remarks">Remarks</Label>
                <Input
                  id="bill-remarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="h-8 text-sm"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-secondary-foreground">
              <Checkbox
                checked={hideDiscountOnPrint}
                onCheckedChange={(checked) =>
                  setHideDiscountOnPrint(checked === true)
                }
                disabled={submitting || isOffline}
              />
              Hide discount on copy
            </label>

            {lines.some((l) => l.kind === "package") && (
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Package print mode"
                value={packagePrintMode}
                onValueChange={(next) => {
                  if (next)
                    setPackagePrintMode(next as "summary" | "itemized");
                }}
                disabled={submitting || isOffline}
              >
                <ToggleGroupItem value="summary">Summary</ToggleGroupItem>
                <ToggleGroupItem value="itemized">Itemized</ToggleGroupItem>
              </ToggleGroup>
            )}
          </div>
        </div>
      </div>

      <div className="shrink-0 space-y-3 border-t border-border bg-card px-5 py-4">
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

        {paymentMode === "split" && (
          <Alert variant="info" className="py-2">
            <AlertDescription className="text-xs">
              Note split amounts in Remarks until split leg inputs arrive in Phase C.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="bill-received">Received (₹)</Label>
            <Input
              id="bill-received"
              type="text"
              inputMode="decimal"
              value={receivedInput}
              onChange={(e) => {
                setReceivedEdited(true);
                setReceivedInput(e.target.value);
              }}
              className="text-right tabular-nums"
              disabled={submitting || isOffline}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={submitting || isOffline || netPaise === 0}
            onClick={() => {
              setReceivedEdited(false);
              setReceivedInput(paiseToRupeesInput(netPaise));
            }}
          >
            Full
          </Button>
        </div>

        {paymentMode !== "cash" && (
          <Input
            id="bill-pay-ref"
            value={paymentRef}
            onChange={(e) => setPaymentRef(e.target.value)}
            placeholder={
              paymentMode === "split"
                ? "Split note / transaction ref"
                : "UPI ref / transaction ID"
            }
            aria-label="Payment reference"
            className="h-8 text-sm tabular-nums"
            disabled={submitting || isOffline}
          />
        )}

        <div className="flex items-end justify-between border-t border-border pt-3">
          <div>
            <div className="text-xs text-muted-foreground">Net payable</div>
            {duePaise > 0 && (
              <div className="text-xs font-medium text-warning tabular-nums">
                Due {formatPaise(duePaise)}
              </div>
            )}
          </div>
          <RupeeDisplay paise={netPaise} size="lg" />
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Button
          size="lg"
          className="w-full justify-between px-4"
          onClick={onSaveAndPrint}
          disabled={submitting || isOffline || lines.length === 0}
        >
          <span>{submitting ? "Saving..." : "Create bill & print"}</span>
          <Kbd className="border-primary-foreground/25 bg-primary-foreground/10 text-primary-foreground">
            Ctrl+↵
          </Kbd>
        </Button>
      </div>
    </aside>
  );
}
