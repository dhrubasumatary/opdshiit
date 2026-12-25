import { useState } from "react";
import { useConvex, usePaginatedQuery, useQuery } from "convex/react";
import {
  CheckCircle2,
  Download,
  IndianRupee,
  ReceiptText,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  stripRoleSuffix,
  type PaymentModeValue,
} from "../../convex/lib/constants";
import { ActionStateButton } from "../components/ActionStateButton";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { DatePickerPopover } from "../components/DatePickerPopover";
import { EmptyState } from "../components/EmptyState";
import { RupeeDisplay } from "../components/RupeeDisplay";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { StatusDot } from "../components/ui/status-dot";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import {
  formatIstDateTime,
  formatPaise,
  getIstBusinessDate,
} from "../lib/format";
import { useActionFeedback } from "../lib/motion";
import { useSession } from "../lib/session";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";

type BillWithModes = Doc<"bills"> & {
  effectiveModes?: PaymentModeValue[];
};

const MODE_BAR_COLOR: Record<PaymentModeValue, string> = {
  cash: "bg-primary",
  upi: "bg-dept-rad",
  card: "bg-dept-pkg",
  bank: "bg-dept-proc",
  split: "bg-muted-foreground",
};

function formatEffectiveModes(bill: BillWithModes): string {
  const modes =
    bill.effectiveModes && bill.effectiveModes.length > 0
      ? bill.effectiveModes
      : [bill.paymentMode];
  return modes.map((m) => PAYMENT_MODE_LABELS[m]).join(" + ");
}

function getYesterdayIst(todayIst: string): string {
  const base = Date.parse(`${todayIst}T00:00:00+05:30`);
  return getIstBusinessDate(base - 24 * 60 * 60 * 1000);
}

function csvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function AdminDailyCollectionTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const convex = useConvex();
  const { canQuery } = useSession();
  const todayIst = useIstToday();
  const yesterdayIst = getYesterdayIst(todayIst);

  const [businessDate, setBusinessDate] = useState(todayIst);
  const [ledgerTab, setLedgerTab] = useState<
    "all" | "discounts" | "due_payments" | "pending_dues"
  >("all");
  const [collectTarget, setCollectTarget] = useState<Doc<"bills"> | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportFeedback = useActionFeedback();

  const summary = useQuery(
    api.collection.getDailySummary,
    canQuery && ledgerTab !== "pending_dues" ? { businessDate } : "skip"
  );

  const {
    results: allBills,
    status: allBillsStatus,
    loadMore: loadMoreAllBills,
  } = usePaginatedQuery(
    api.collection.listDailyBills,
    canQuery && ledgerTab === "all" ? { businessDate } : "skip",
    { initialNumItems: 25 }
  );

  const {
    results: discountedBills,
    status: discountedStatus,
    loadMore: loadMoreDiscounted,
  } = usePaginatedQuery(
    api.collection.listDailyBills,
    canQuery && ledgerTab === "discounts"
      ? { businessDate, discountedOnly: true }
      : "skip",
    { initialNumItems: 25 }
  );

  const {
    results: duePayments,
    status: duePaymentsStatus,
    loadMore: loadMoreDuePayments,
  } = usePaginatedQuery(
    api.collection.listDailyDuePayments,
    canQuery && ledgerTab === "due_payments" ? { businessDate } : "skip",
    { initialNumItems: 25 }
  );

  const {
    results: pendingDues,
    status: pendingDuesStatus,
    loadMore: loadMorePendingDues,
  } = usePaginatedQuery(
    api.collection.listPendingDues,
    canQuery && ledgerTab === "pending_dues" ? {} : "skip",
    { initialNumItems: 25 }
  );

  async function exportCsv() {
    if (exporting || isOffline) return;
    setExporting(true);
    try {
      const discountedOnly = ledgerTab === "discounts";
      const { rows, truncated } = await convex.query(
        api.collection.exportDailyBills,
        {
          businessDate,
          discountedOnly,
        }
      );

      const header = [
        "Bill No",
        "Lab No",
        "Date IST",
        "Patient",
        "UHID",
        "Mode",
        "Gross (INR)",
        "Discount (INR)",
        "Net (INR)",
        "Received (INR)",
        "Due (INR)",
        "Status",
        "Discount Approver",
      ];
      const lines = [
        header.map(csvCell).join(","),
        ...rows.map((b) =>
          [
            b.billNo,
            b.labNo ?? "",
            formatIstDateTime(b.createdAt),
            b.patientSnapshot.fullName,
            b.patientSnapshot.uhid,
            PAYMENT_MODE_LABELS[b.paymentMode],
            (b.grossPaise / 100).toFixed(2),
            (b.discountPaise / 100).toFixed(2),
            (b.netPaise / 100).toFixed(2),
            (b.receivedPaise / 100).toFixed(2),
            (b.duePaise / 100).toFixed(2),
            b.status,
            b.discountApprover ?? "",
          ]
            .map(csvCell)
            .join(",")
        ),
      ];

      const blob = new Blob([`\uFEFF${lines.join("\n")}`], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `opd-desk-collection-${businessDate}${discountedOnly ? "-discounts" : ""}.csv`;
      link.click();
      URL.revokeObjectURL(url);

      if (truncated) {
        exportFeedback.flashError();
        onNotice(
          "error",
          `Exported first 500 rows for ${businessDate}.`
        );
      } else {
        exportFeedback.flashSuccess();
        onNotice(
          "success",
          `Exported ${rows.length} row${rows.length === 1 ? "" : "s"}.`
        );
      }
    } catch {
      exportFeedback.flashError();
      onNotice("error", "Could not export CSV.");
    } finally {
      setExporting(false);
    }
  }

  const canExport =
    !isOffline &&
    !exporting &&
    ((ledgerTab === "all" && allBills.length > 0) ||
      (ledgerTab === "discounts" && discountedBills.length > 0));

  const datePresetValue =
    businessDate === todayIst
      ? "today"
      : businessDate === yesterdayIst
        ? "yesterday"
        : "";

  const modeTotal = summary
    ? PAYMENT_MODES.reduce((sum, m) => sum + summary.byPaymentMode[m], 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {ledgerTab === "pending_dues" ? (
          <div className="text-xs text-muted-foreground">All dates · oldest first</div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Quick date"
              value={datePresetValue}
              onValueChange={(val) => {
                if (val === "today") setBusinessDate(todayIst);
                if (val === "yesterday") setBusinessDate(yesterdayIst);
              }}
            >
              <ToggleGroupItem value="today">Today</ToggleGroupItem>
              <ToggleGroupItem value="yesterday">Yesterday</ToggleGroupItem>
            </ToggleGroup>
            <DatePickerPopover
              value={businessDate}
              onChange={(next) => {
                if (next) setBusinessDate(next);
              }}
              ariaLabel="Collection date"
              className="h-7 px-2.5 text-xs"
            />
          </div>
        )}
      </div>

      {/* Single hero Collected figure + quiet inline stats (no 6 rainbow boxes) */}
      {ledgerTab !== "pending_dues" && (
        <section className="space-y-4">
          {summary === undefined ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-56" />
              <Skeleton className="h-2.5 w-full rounded-full" />
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">
                    Collected
                  </div>
                  <RupeeDisplay
                    paise={summary.totalCollectedPaise}
                    animate
                    className="text-3xl font-semibold tracking-tight text-foreground"
                  />
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {summary.oldDuesCollectedPaise > 0
                      ? `${formatPaise(summary.collectedPaise)} from bill date · ${formatPaise(summary.oldDuesCollectedPaise)} prior dues`
                      : "From bill date"}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-7 gap-y-2.5 sm:flex sm:flex-wrap sm:items-end">
                  <QuietStat label="Net" paise={summary.netPaise} />
                  <QuietStat label="Discounts" paise={summary.discountPaise} />
                  <QuietStat
                    label="Due"
                    paise={summary.duePaise}
                    tone={summary.duePaise > 0 ? "warn" : "muted"}
                  />
                  <QuietStat
                    label="Cancelled"
                    paise={summary.cancelledPaise}
                    tone={summary.cancelledCount > 0 ? "crit" : "muted"}
                  />
                  <div className="space-y-0.5 tabular-nums">
                    <div className="text-xs text-muted-foreground">Bills</div>
                    <div className="text-sm font-semibold text-foreground">
                      {summary.billCount}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted/80">
                  {modeTotal > 0 &&
                    PAYMENT_MODES.map((mode) => {
                      const val = summary.byPaymentMode[mode];
                      if (val <= 0) return null;
                      const pct = (val / modeTotal) * 100;
                      return (
                        <div
                          key={mode}
                          style={{ width: `${pct}%` }}
                          title={`${PAYMENT_MODE_LABELS[mode]}: ${formatPaise(val)}`}
                          className={cn(
                            "h-full transition-[width] duration-300",
                            MODE_BAR_COLOR[mode]
                          )}
                        />
                      );
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums">
                  {PAYMENT_MODES.filter(
                    (mode) => mode !== "split" || summary.byPaymentMode.split > 0
                  ).map((mode) => (
                    <span key={mode} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn("size-2 rounded-full", MODE_BAR_COLOR[mode])}
                      />
                      <span className="text-muted-foreground">
                        {PAYMENT_MODE_LABELS[mode]}
                      </span>
                      <span className="font-medium text-foreground">
                        {formatPaise(summary.byPaymentMode[mode])}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="opd-no-scrollbar max-w-full overflow-x-auto">
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Collection view"
              value={ledgerTab}
              onValueChange={(next) => {
                if (next) {
                  setLedgerTab(
                    next as "all" | "discounts" | "due_payments" | "pending_dues"
                  );
                }
              }}
            >
              <ToggleGroupItem value="all">All bills</ToggleGroupItem>
              <ToggleGroupItem value="discounts">Discounts</ToggleGroupItem>
              <ToggleGroupItem value="due_payments">Due payments</ToggleGroupItem>
              <ToggleGroupItem value="pending_dues">Pending dues</ToggleGroupItem>
            </ToggleGroup>
          </div>

          {(ledgerTab === "all" || ledgerTab === "discounts") && (
            <ActionStateButton
              variant="outline"
              size="sm"
              state={exporting ? "loading" : exportFeedback.state}
              idleIcon={Download}
              loadingLabel="Exporting..."
              successLabel="Exported"
              disabled={!canExport}
              onClick={() => void exportCsv()}
            >
              Export CSV
            </ActionStateButton>
          )}
        </div>

        {ledgerTab === "all" && (
          <BillsLedgerTable
            bills={allBills}
            loading={allBillsStatus === "LoadingFirstPage"}
            canLoadMore={allBillsStatus === "CanLoadMore"}
            onLoadMore={() => loadMoreAllBills(25)}
            emptyText="No bills for this date."
            showDiscountColumns={false}
            isOffline={isOffline}
            onCollectDue={setCollectTarget}
          />
        )}

        {ledgerTab === "discounts" && (
          <BillsLedgerTable
            bills={discountedBills}
            loading={discountedStatus === "LoadingFirstPage"}
            canLoadMore={discountedStatus === "CanLoadMore"}
            onLoadMore={() => loadMoreDiscounted(25)}
            emptyText="No discounted bills for this date."
            showDiscountColumns
            isOffline={isOffline}
            onCollectDue={setCollectTarget}
          />
        )}

        {ledgerTab === "due_payments" && (
          <section className="border-t border-border/70">
            <Table>
              <TableHeader className="bg-transparent">
                <TableRow className="border-b border-border/70 hover:bg-transparent">
                  <TableHead>Time</TableHead>
                  <TableHead>Bill No</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Collected by</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {duePaymentsStatus === "LoadingFirstPage" &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <TableRow key={idx} className="hover:bg-transparent">
                      <TableCell colSpan={5}>
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {duePaymentsStatus !== "LoadingFirstPage" &&
                  duePayments.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="p-0">
                        <EmptyState
                          icon={IndianRupee}
                          title="No due payments for this date."
                        />
                      </TableCell>
                    </TableRow>
                  )}
                {duePayments.map((pay) => (
                  <TableRow key={pay._id} className="border-b border-border/50">
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {formatIstDateTime(pay.createdAt)}
                    </TableCell>
                    <TableCell className="opd-mono whitespace-nowrap text-xs font-medium text-foreground">
                      {pay.billNo}
                    </TableCell>
                    <TableCell className="text-secondary-foreground">
                      {PAYMENT_MODE_LABELS[pay.paymentMode]}
                      {pay.paymentRef ? ` · ${pay.paymentRef}` : ""}
                    </TableCell>
                    <TableCell className="text-secondary-foreground">
                      {stripRoleSuffix(pay.collectedByName)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium text-foreground tabular-nums">
                      {formatPaise(pay.amountPaise)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {duePaymentsStatus === "CanLoadMore" && (
              <div className="flex justify-center pt-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => loadMoreDuePayments(25)}
                >
                  Load more
                </Button>
              </div>
            )}
          </section>
        )}

        {ledgerTab === "pending_dues" && (
          <BillsLedgerTable
            bills={pendingDues}
            loading={pendingDuesStatus === "LoadingFirstPage"}
            canLoadMore={pendingDuesStatus === "CanLoadMore"}
            onLoadMore={() => loadMorePendingDues(25)}
            emptyText="No unpaid bills."
            showDiscountColumns={false}
            isOffline={isOffline}
            onCollectDue={setCollectTarget}
          />
        )}
      </div>

      <CollectDueDialog
        bill={collectTarget}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setCollectTarget(null);
        }}
        onCollected={(msg) => onNotice("success", msg)}
      />
    </div>
  );
}

function QuietStat({
  label,
  paise,
  tone = "normal",
}: {
  label: string;
  paise: number;
  tone?: "normal" | "muted" | "warn" | "crit";
}) {
  return (
    <div className="space-y-0.5 tabular-nums">
      <div className="text-xs text-muted-foreground">{label}</div>
      <RupeeDisplay
        paise={paise}
        animate
        className={cn(
          "text-sm font-semibold",
          tone === "warn"
            ? "text-warning"
            : tone === "crit"
              ? "text-destructive-text"
              : tone === "muted"
                ? "text-muted-foreground"
                : "text-foreground"
        )}
      />
    </div>
  );
}

function BillsLedgerTable({
  bills,
  loading,
  canLoadMore,
  onLoadMore,
  emptyText,
  showDiscountColumns,
  isOffline,
  onCollectDue,
}: {
  bills: BillWithModes[];
  loading: boolean;
  canLoadMore: boolean;
  onLoadMore: () => void;
  emptyText: string;
  showDiscountColumns: boolean;
  isOffline: boolean;
  onCollectDue: (bill: Doc<"bills">) => void;
}) {
  const colSpan = 7;
  return (
    <section className="border-t border-border/70">
      <Table>
        <TableHeader className="bg-transparent">
          <TableRow className="border-b border-border/70 hover:bg-transparent">
            <TableHead>Bill No</TableHead>
            <TableHead className="hidden sm:table-cell">Patient</TableHead>
            {showDiscountColumns ? (
              <>
                <TableHead className="text-right">Discount</TableHead>
                <TableHead className="hidden lg:table-cell">Category</TableHead>
                <TableHead className="hidden md:table-cell">Approver</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </>
            ) : (
              <>
                <TableHead className="hidden lg:table-cell">Time / Mode</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="hidden md:table-cell text-right">Paid</TableHead>
                <TableHead className="text-right">Due</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading &&
            Array.from({ length: 4 }).map((_, idx) => (
              <TableRow key={idx} className="hover:bg-transparent">
                <TableCell colSpan={colSpan}>
                  <Skeleton className="h-6 w-full" />
                </TableCell>
              </TableRow>
            ))}

          {!loading && bills.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={colSpan} className="p-0">
                <EmptyState
                  icon={
                    emptyText.toLowerCase().includes("unpaid")
                      ? CheckCircle2
                      : ReceiptText
                  }
                  title={emptyText}
                />
              </TableCell>
            </TableRow>
          )}

          {bills.map((bill) => (
            <TableRow key={bill._id}>
              <TableCell className="opd-mono whitespace-nowrap px-3 text-xs font-medium text-foreground">
                <div>{bill.billNo}</div>
                <div className="font-sans text-xs font-normal text-muted-foreground sm:hidden">
                  {bill.patientSnapshot.fullName}
                </div>
              </TableCell>
              <TableCell className="hidden whitespace-nowrap px-3 sm:table-cell">
                <div className="font-medium text-foreground">
                  {bill.patientSnapshot.fullName}
                </div>
                <div className="opd-mono whitespace-nowrap text-xs text-muted-foreground">
                  {bill.patientSnapshot.uhid}
                </div>
              </TableCell>

              {showDiscountColumns ? (
                <>
                  <TableCell className="whitespace-nowrap text-right text-warning tabular-nums">
                    {formatPaise(bill.discountPaise)}
                  </TableCell>
                  <TableCell className="hidden text-secondary-foreground lg:table-cell">
                    {bill.discountCategory ?? "—"}
                  </TableCell>
                  <TableCell className="hidden text-foreground md:table-cell">
                    {bill.discountApprover ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium text-foreground tabular-nums">
                    {formatPaise(bill.netPaise)}
                  </TableCell>
                  <TableCell className="text-right">
                    {bill.status === "cancelled" ? (
                      <StatusDot tone="crit" label="Cancelled" />
                    ) : bill.status === "partial" ? (
                      <StatusDot tone="warn" label="Partial" />
                    ) : (
                      <StatusDot tone="ok" label="Paid" />
                    )}
                  </TableCell>
                </>
              ) : (
                <>
                  <TableCell className="hidden whitespace-nowrap lg:table-cell">
                    <div className="text-xs text-secondary-foreground tabular-nums">
                      {formatIstDateTime(bill.createdAt)}
                    </div>
                    <div className="text-xs font-medium text-muted-foreground">
                      {formatEffectiveModes(bill)}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-foreground tabular-nums">
                    {formatPaise(bill.netPaise)}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-right text-secondary-foreground tabular-nums md:table-cell">
                    {formatPaise(bill.receivedPaise)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {bill.status === "cancelled" ? (
                      <span className="text-muted-foreground">—</span>
                    ) : bill.duePaise > 0 ? (
                      <span className="font-medium text-warning">
                        {formatPaise(bill.duePaise)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-3 text-right">
                    {bill.status === "cancelled" ? (
                      <StatusDot tone="crit" label="Cancelled" />
                    ) : bill.status === "partial" && bill.duePaise > 0 ? (
                      <Button
                        variant="link"
                        size="sm"
                        disabled={isOffline}
                        onClick={() => onCollectDue(bill)}
                      >
                        Collect due
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">Paid</span>
                    )}
                  </TableCell>
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {canLoadMore && (
        <div className="flex justify-center border-t border-border py-3">
          <Button variant="outline" size="sm" onClick={onLoadMore}>
            Load more
          </Button>
        </div>
      )}
    </section>
  );
}
