import { ChevronDown, Minus, Plus, Printer, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  paiseToRupeesInput,
  PAYMENT_MODE_LABELS,
  type PaymentModeValue,
} from "../../../convex/lib/constants";
import { formatPaise } from "../../lib/format";
import { DUR, EASE_CLINICAL, type ActionState } from "../../lib/motion";
import { cn } from "../../lib/utils";
import { ActionStateButton } from "../ActionStateButton";
import { DepartmentIconChip } from "../DepartmentBadge";
import { RupeeDisplay } from "../RupeeDisplay";
import { UpiQrCard } from "../UpiQrCard";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { ScrollArea } from "../ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import type { DraftBillLine } from "./types";

function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent;
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

const DESK_PAYMENT_MODES: ReadonlyArray<Exclude<PaymentModeValue, "split">> = [
  "cash",
  "upi",
  "card",
  "bank",
];

type FacilityUpiConfig = {
  upiVpa?: string;
  upiPayeeName?: string;
  upiMerchantMode?: boolean;
  upiMc?: string;
  hospitalName: string;
};

/**
 * Full-height 3-zone fixed-frame Bill card:
 * 1) Pinned header, 2) Invisible-until-scroll ScrollArea middle (lines + QR + disclosures),
 * 3) Pinned bottom checkout dock so Total / Payment / Save & Print NEVER leave view.
 */
export function BillLedgerPane({
  lines,
  onClear,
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
  upiConfig,
  upiConfirmed,
  setUpiConfirmed,
  patientUhid,
  receivedInput,
  setReceivedInput,
  setReceivedEdited,
  discountPaise,
  netPaise,
  receivedPaise,
  duePaise,
  error,
  submitting,
  saveState = "idle",
  isOffline,
  onSaveAndPrint,
  inSheet = false,
}: {
  lines: DraftBillLine[];
  onClear: () => void;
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
  paymentMode: Exclude<PaymentModeValue, "split">;
  setPaymentMode: (value: Exclude<PaymentModeValue, "split">) => void;
  paymentRef: string;
  setPaymentRef: (value: string) => void;
  upiConfig?: FacilityUpiConfig;
  upiConfirmed: boolean;
  setUpiConfirmed: (value: boolean) => void;
  patientUhid: string;
  receivedInput: string;
  setReceivedInput: (value: string) => void;
  setReceivedEdited: (edited: boolean) => void;
  discountPaise: number;
  netPaise: number;
  receivedPaise: number;
  duePaise: number;
  error: string | null;
  submitting: boolean;
  saveState?: ActionState;
  isOffline: boolean;
  onSaveAndPrint: () => void;
  inSheet?: boolean;
}) {
  const saveKeyLabel = isApplePlatform() ? "⌘↵" : "Ctrl+↵";
  const effectiveState: ActionState = submitting ? "loading" : saveState;
  const grossPaise = lines.reduce(
    (sum, line) => sum + line.unitPricePaise * line.quantity,
    0
  );
  const needsUpiConfirm =
    paymentMode === "upi" &&
    receivedPaise > 0 &&
    Boolean(upiConfig?.upiVpa?.trim());

  return (
    <aside
      data-tour={inSheet ? undefined : "fd-bill-desk"}
      className={cn(
        inSheet
          ? "flex min-h-0 flex-1 flex-col overflow-hidden"
          : "opd-inset-card flex min-h-0 flex-col overflow-hidden rounded-2xl lg:h-full"
      )}
    >
      {/* Zone 1: Pinned Header */}
      {!inSheet && (
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-glass-divider px-4">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Current bill
            </h2>
            {lines.length > 0 && (
              <motion.span
                key={lines.length}
                initial={{ scale: 0.85, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: DUR.micro }}
                className="rounded-full bg-glass-track px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
              >
                {lines.length}
              </motion.span>
            )}
          </div>
          {lines.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClear}
              className="h-7 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Clear
            </Button>
          )}
        </div>
      )}

      {/* Zone 2: Scrollable middle (lines, disclosures, UPI QR) */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 px-4 py-3">
          {lines.length === 0 ? (
            <div className="rounded-xl bg-subtle/60 px-4 py-8 text-center text-xs text-muted-foreground">
              Pick a consultation, test, or package on the left to start billing.
            </div>
          ) : (
            <div className="divide-y divide-glass-divider rounded-xl bg-subtle/45 px-3">
              <AnimatePresence initial={false}>
                {lines.map((line) => (
                  <motion.div
                    key={line.key}
                    layout="position"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: DUR.fast, ease: EASE_CLINICAL }}
                    className="overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-2 py-2.5">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <DepartmentIconChip
                          department={
                            line.kind === "package"
                              ? "package"
                              : (line.department ?? "opd")
                          }
                          className="mt-0.5 size-7 rounded-lg"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium leading-snug text-foreground">
                            {line.name}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div className="inline-flex h-6 items-center rounded-full bg-card p-0.5 shadow-glass-xs">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Decrease quantity for ${line.name}`}
                                disabled={submitting || isOffline}
                                onClick={() =>
                                  setLineQuantity(line.key, line.quantity - 1)
                                }
                                className="size-5 rounded-full"
                              >
                                <Minus className="size-3" />
                              </Button>
                              <span className="w-5 text-center text-xs font-semibold text-foreground tabular-nums">
                                {line.quantity}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Increase quantity for ${line.name}`}
                                disabled={submitting || isOffline}
                                onClick={() =>
                                  setLineQuantity(line.key, line.quantity + 1)
                                }
                                className="size-5 rounded-full"
                              >
                                <Plus className="size-3" />
                              </Button>
                            </div>
                            <span className="opd-mono text-xs text-muted-foreground">
                              {line.code}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="text-sm font-semibold text-foreground tabular-nums">
                          {formatPaise(line.unitPricePaise * line.quantity)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${line.name}`}
                          disabled={submitting || isOffline}
                          onClick={() => setLineQuantity(line.key, 0)}
                          className="size-6 rounded-full text-muted-foreground hover:text-destructive-text"
                        >
                          <X className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}

          {/* Disclosures */}
          <div className="divide-y divide-glass-divider overflow-hidden rounded-xl bg-subtle/45">
            <div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDiscountOpen((v) => !v)}
                className="flex h-9 w-full items-center justify-between rounded-none px-3 text-xs font-medium text-foreground hover:bg-hover/40"
              >
                <span>
                  {discountPaise > 0
                    ? `Discount (−${formatPaise(discountPaise)})`
                    : "Add discount"}
                </span>
                <ChevronDown
                  className={cn(
                    "size-3.5 text-muted-foreground transition-transform duration-150",
                    discountOpen && "rotate-180"
                  )}
                />
              </Button>
              <AnimatePresence initial={false}>
                {discountOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: DUR.fast, ease: EASE_CLINICAL }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-2 px-3 pt-1 pb-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label htmlFor="bill-discount">Amount (₹)</Label>
                          <Input
                            id="bill-discount"
                            type="text"
                            inputMode="decimal"
                            value={discountInput}
                            onChange={(e) => setDiscountInput(e.target.value)}
                            placeholder="0"
                            className="bg-card text-right tabular-nums"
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
                            className="bg-card"
                            disabled={submitting || isOffline}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="bill-discount-approver">Approved by</Label>
                        <Input
                          id="bill-discount-approver"
                          value={discountApprover}
                          onChange={(e) => setDiscountApprover(e.target.value)}
                          placeholder="Required if discounted"
                          className="bg-card"
                          disabled={submitting || isOffline}
                        />
                      </div>
                      {discountPaise > 0 && (
                        <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-secondary-foreground">
                          <Checkbox
                            checked={hideDiscountOnPrint}
                            onCheckedChange={(checked) =>
                              setHideDiscountOnPrint(checked === true)
                            }
                            disabled={submitting || isOffline}
                          />
                          Hide discount on patient receipt
                        </label>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRemarksOpen((v) => !v)}
                className="flex h-9 w-full items-center justify-between rounded-none px-3 text-xs font-medium text-foreground hover:bg-hover/40"
              >
                <span>
                  {remarks.trim() || homeCollector.trim()
                    ? "Note / home collector added"
                    : "Add note or home collector"}
                </span>
                <ChevronDown
                  className={cn(
                    "size-3.5 text-muted-foreground transition-transform duration-150",
                    remarksOpen && "rotate-180"
                  )}
                />
              </Button>
              <AnimatePresence initial={false}>
                {remarksOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: DUR.fast, ease: EASE_CLINICAL }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-2 px-3 pt-1 pb-3">
                      <div className="space-y-1">
                        <Label htmlFor="bill-collector">Home collector</Label>
                        <Input
                          id="bill-collector"
                          value={homeCollector}
                          onChange={(e) => setHomeCollector(e.target.value)}
                          className="bg-card"
                          disabled={submitting || isOffline}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="bill-remarks">Remarks</Label>
                        <Input
                          id="bill-remarks"
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          className="bg-card"
                          disabled={submitting || isOffline}
                        />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {lines.some((l) => l.kind === "package") && (
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs text-muted-foreground">Package receipt</span>
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Package print mode"
                value={packagePrintMode}
                onValueChange={(next) => {
                  if (next) setPackagePrintMode(next as "summary" | "itemized");
                }}
                disabled={submitting || isOffline}
              >
                <ToggleGroupItem value="summary">Summary</ToggleGroupItem>
                <ToggleGroupItem value="itemized">Itemized</ToggleGroupItem>
              </ToggleGroup>
            </div>
          )}

          {/* Dynamic UPI QR inside scrollable middle so checkout dock stays pinned */}
          <AnimatePresence initial={false}>
            {paymentMode === "upi" && receivedPaise > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: DUR.fast, ease: EASE_CLINICAL }}
                className="overflow-hidden"
              >
                <div className="space-y-2 pt-0.5">
                  <UpiQrCard
                    vpa={upiConfig?.upiVpa}
                    payeeName={
                      upiConfig?.upiPayeeName || upiConfig?.hospitalName || "Clinic"
                    }
                    amountPaise={receivedPaise}
                    note={`OPD ${patientUhid}`}
                    merchantMode={upiConfig?.upiMerchantMode}
                    mcc={upiConfig?.upiMc}
                    compact
                  />
                  {needsUpiConfirm && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-accent/65 px-3 py-2 text-xs text-foreground">
                      <Checkbox
                        checked={upiConfirmed}
                        onCheckedChange={(checked) =>
                          setUpiConfirmed(checked === true)
                        }
                        disabled={submitting || isOffline}
                        className="mt-0.5"
                      />
                      <span className="tabular-nums">
                        Confirmed {formatPaise(receivedPaise)} received in UPI app
                      </span>
                    </label>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {paymentMode !== "cash" && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: DUR.fast, ease: EASE_CLINICAL }}
                className="overflow-hidden"
              >
                <div className="space-y-1">
                  <Label
                    htmlFor="bill-pay-ref"
                    className="text-xs text-muted-foreground"
                  >
                    {paymentMode === "upi"
                      ? "UPI UTR / Ref (optional)"
                      : "Reference / transaction ID (optional)"}
                  </Label>
                  <Input
                    id="bill-pay-ref"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="Optional"
                    className="h-9 rounded-xl tabular-nums"
                    disabled={submitting || isOffline}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </ScrollArea>

      {/* Zone 3: Pinned Checkout Dock — always 100% visible at 720p/768p/900p */}
      <div
        data-tour={inSheet ? undefined : "fd-bill-pay"}
        className="shrink-0 space-y-2.5 border-t border-glass-divider bg-card px-4 py-3"
      >
        <div className="flex items-end justify-between gap-2">
          <div className="min-h-8">
            <div className="text-xs font-medium text-muted-foreground">Total</div>
            <div className="h-4 text-xs tabular-nums">
              {duePaise > 0 ? (
                <span className="font-medium text-warning">
                  Due {formatPaise(duePaise)}
                </span>
              ) : discountPaise > 0 ? (
                <span className="text-primary">
                  {formatPaise(grossPaise)} − {formatPaise(discountPaise)}
                </span>
              ) : null}
            </div>
          </div>
          <RupeeDisplay paise={netPaise} size="lg" animate />
        </div>

        <ToggleGroup
          type="single"
          size="sm"
          aria-label="Payment mode"
          value={paymentMode}
          onValueChange={(next) => {
            if (next) setPaymentMode(next as Exclude<PaymentModeValue, "split">);
          }}
          disabled={submitting || isOffline}
          className="w-full"
        >
          {DESK_PAYMENT_MODES.map((mode) => (
            <ToggleGroupItem key={mode} value={mode} className="flex-1 px-2">
              {PAYMENT_MODE_LABELS[mode]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="flex items-center gap-2">
          <Label
            htmlFor="bill-received"
            className="shrink-0 text-xs text-muted-foreground"
          >
            Received
          </Label>
          <div className="relative flex flex-1 items-center">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 text-xs text-muted-foreground"
            >
              ₹
            </span>
            <Input
              id="bill-received"
              type="text"
              inputMode="decimal"
              value={receivedInput}
              onChange={(e) => {
                setReceivedEdited(true);
                setReceivedInput(e.target.value);
              }}
              placeholder="0.00"
              className="h-9 rounded-xl pr-12 pl-6 text-right text-sm font-medium tabular-nums"
              disabled={submitting || isOffline}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting || isOffline || netPaise === 0}
              onClick={() => {
                setReceivedEdited(false);
                setReceivedInput(paiseToRupeesInput(netPaise));
              }}
              className="absolute right-1 h-7 rounded-lg px-2 text-xs font-medium text-primary hover:bg-accent"
            >
              Full
            </Button>
          </div>
        </div>

        {error && (
          <Alert variant="destructive" className="py-2">
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        <ActionStateButton
          state={effectiveState}
          idleIcon={Printer}
          size="lg"
          className="h-10 w-full rounded-xl"
          onClick={onSaveAndPrint}
          disabled={
            submitting ||
            isOffline ||
            lines.length === 0 ||
            (needsUpiConfirm && !upiConfirmed)
          }
        >
          <span>
            {effectiveState === "loading"
              ? "Saving..."
              : effectiveState === "success"
                ? "Billed"
                : needsUpiConfirm
                  ? "Mark paid & print"
                  : "Save & print receipt"}
          </span>
          <span className="ml-1 rounded bg-primary-foreground/15 px-1.5 py-0.5 text-xs font-normal opacity-85">
            {saveKeyLabel}
          </span>
        </ActionStateButton>
      </div>
    </aside>
  );
}
