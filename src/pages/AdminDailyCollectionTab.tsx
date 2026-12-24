import { useState } from "react";
import { useConvex, usePaginatedQuery, useQuery } from "convex/react";
import { Download } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from "../../convex/lib/constants";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import {
  formatIstDateTime,
  formatPaise,
  getIstBusinessDate,
} from "../lib/format";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";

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
  const todayIst = useIstToday();
  const yesterdayIst = getYesterdayIst(todayIst);

  const [businessDate, setBusinessDate] = useState(todayIst);
  const [ledgerTab, setLedgerTab] = useState<
    "all" | "discounts" | "due_payments" | "pending_dues"
  >("all");
  const [collectTarget, setCollectTarget] = useState<Doc<"bills"> | null>(null);
  const [exporting, setExporting] = useState(false);

  const summary = useQuery(api.collection.getDailySummary, { businessDate });

  const {
    results: allBills,
    status: allBillsStatus,
    loadMore: loadMoreAllBills,
  } = usePaginatedQuery(
    api.collection.listDailyBills,
    ledgerTab === "all" ? { businessDate } : "skip",
    { initialNumItems: 25 }
  );

  const {
    results: discountedBills,
    status: discountedStatus,
    loadMore: loadMoreDiscounted,
  } = usePaginatedQuery(
    api.collection.listDailyBills,
    ledgerTab === "discounts" ? { businessDate, discountedOnly: true } : "skip",
    { initialNumItems: 25 }
  );

  const {
    results: duePayments,
    status: duePaymentsStatus,
    loadMore: loadMoreDuePayments,
  } = usePaginatedQuery(
    api.collection.listDailyDuePayments,
    ledgerTab === "due_payments" ? { businessDate } : "skip",
    { initialNumItems: 25 }
  );

  const {
    results: pendingDues,
    status: pendingDuesStatus,
    loadMore: loadMorePendingDues,
  } = usePaginatedQuery(
    api.collection.listPendingDues,
    ledgerTab === "pending_dues" ? {} : "skip",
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
        onNotice(
          "error",
          `Exported first 500 rows for ${businessDate} (day has more than 500 bills).`
        );
      }
    } catch {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {ledgerTab === "pending_dues" ? (
          <p className="text-sm text-secondary-foreground">
            Showing all unpaid partial bills across all dates (oldest first).
          </p>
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
            <Input
              type="date"
              value={businessDate}
              onChange={(e) => {
                if (e.target.value) setBusinessDate(e.target.value);
              }}
              aria-label="Collection date (IST)"
              className="h-8 w-40 text-sm tabular-nums"
            />
          </div>
        )}

        {(ledgerTab === "all" || ledgerTab === "discounts") && (
          <Button
            variant="outline"
            size="sm"
            disabled={!canExport}
            onClick={() => void exportCsv()}
          >
            <Download className="size-3.5" strokeWidth={1.6} />
            {exporting ? "Exporting..." : "Export CSV"}
          </Button>
        )}
      </div>

      {/* Unified KPI summary + inline mode split (no redundant 1-row table) */}
      <section className="divide-y divide-border border-y border-border bg-ledger">
        {summary === undefined ? (
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:grid-cols-6">
              <SummaryCell
                label="Gross billed"
                value={formatPaise(summary.grossPaise)}
                sub={`${summary.billCount} bill${summary.billCount === 1 ? "" : "s"}`}
              />
              <SummaryCell
                label="Discounts"
                value={formatPaise(summary.discountPaise)}
              />
              <SummaryCell
                label="Net billed"
                value={formatPaise(summary.netPaise)}
              />
              <SummaryCell
                label="Collected today"
                value={formatPaise(summary.totalCollectedPaise)}
                sub={
                  <span className="flex flex-col leading-4">
                    <span className="whitespace-nowrap">
                      {formatPaise(summary.collectedPaise)} new
                    </span>
                    <span className="whitespace-nowrap">
                      + {formatPaise(summary.oldDuesCollectedPaise)} old
                    </span>
                  </span>
                }
              />
              <SummaryCell
                label="Due balance"
                value={formatPaise(summary.duePaise)}
                tone={summary.duePaise > 0 ? "warn" : "normal"}
              />
              <SummaryCell
                label="Cancelled"
                value={formatPaise(summary.cancelledPaise)}
                sub={`${summary.cancelledCount} bill${summary.cancelledCount === 1 ? "" : "s"}`}
                tone={summary.cancelledCount > 0 ? "crit" : "normal"}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-card px-4 py-2.5 text-xs tabular-nums">
              <span className="font-medium text-muted-foreground">
                By mode
              </span>
              {PAYMENT_MODES.map((mode) => (
                <span key={mode} className="inline-flex items-center gap-1.5">
                  <span className="text-secondary-foreground">
                    {PAYMENT_MODE_LABELS[mode]}
                  </span>
                  <span className="font-medium text-foreground">
                    {formatPaise(summary.byPaymentMode[mode])}
                  </span>
                </span>
              ))}
            </div>
          </>
        )}
      </section>

      <Tabs
        value={ledgerTab}
        onValueChange={(next) =>
          setLedgerTab(
            next as "all" | "discounts" | "due_payments" | "pending_dues"
          )
        }
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="all">All bills</TabsTrigger>
          <TabsTrigger value="discounts">Discounts</TabsTrigger>
          <TabsTrigger value="due_payments">Due payments</TabsTrigger>
          <TabsTrigger value="pending_dues">Pending dues</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <BillsLedgerTable
            bills={allBills}
            loading={allBillsStatus === "LoadingFirstPage"}
            canLoadMore={allBillsStatus === "CanLoadMore"}
            onLoadMore={() => loadMoreAllBills(25)}
            emptyText="No bills recorded for this IST date."
            showDiscountColumns={false}
            isOffline={isOffline}
            onCollectDue={setCollectTarget}
          />
        </TabsContent>

        <TabsContent value="discounts">
          <BillsLedgerTable
            bills={discountedBills}
            loading={discountedStatus === "LoadingFirstPage"}
            canLoadMore={discountedStatus === "CanLoadMore"}
            onLoadMore={() => loadMoreDiscounted(25)}
            emptyText="No discounted bills for this IST date."
            showDiscountColumns
            isOffline={isOffline}
            onCollectDue={setCollectTarget}
          />
        </TabsContent>

        <TabsContent value="due_payments">
          <section className="border-y border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Time (IST)</TableHead>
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
                      <TableCell
                        colSpan={5}
                        className="py-10 text-center text-muted-foreground"
                      >
                        No due settlements collected on this IST date.
                      </TableCell>
                    </TableRow>
                  )}
                {duePayments.map((pay) => (
                  <TableRow key={pay._id}>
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
                      {pay.collectedByName}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium text-foreground tabular-nums">
                      {formatPaise(pay.amountPaise)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {duePaymentsStatus === "CanLoadMore" && (
              <div className="flex justify-center border-t border-border py-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadMoreDuePayments(25)}
                >
                  Load more
                </Button>
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="pending_dues">
          <BillsLedgerTable
            bills={pendingDues}
            loading={pendingDuesStatus === "LoadingFirstPage"}
            canLoadMore={pendingDuesStatus === "CanLoadMore"}
            onLoadMore={() => loadMorePendingDues(25)}
            emptyText="No outstanding unpaid bills."
            showDiscountColumns={false}
            isOffline={isOffline}
            onCollectDue={setCollectTarget}
          />
        </TabsContent>
      </Tabs>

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

function SummaryCell({
  label,
  value,
  sub,
  tone = "normal",
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  tone?: "normal" | "warn" | "crit";
}) {
  return (
    <div className="px-4 py-4 tabular-nums">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 whitespace-nowrap text-base font-semibold tracking-tight",
          tone === "warn"
            ? "text-warning"
            : tone === "crit"
              ? "text-destructive-text"
              : "text-foreground"
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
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
  bills: Doc<"bills">[];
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
    <section className="border-y border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Bill No</TableHead>
            <TableHead>Patient</TableHead>
            {showDiscountColumns ? (
              <>
                <TableHead className="text-right">Discount</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Approver</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </>
            ) : (
              <>
                <TableHead>Time / Mode</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="text-right">Paid</TableHead>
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
              <TableCell
                colSpan={colSpan}
                className="py-10 text-center text-muted-foreground"
              >
                {emptyText}
              </TableCell>
            </TableRow>
          )}

          {bills.map((bill) => (
            <TableRow key={bill._id}>
              <TableCell className="opd-mono whitespace-nowrap text-xs font-medium text-foreground">
                {bill.billNo}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <div className="text-foreground">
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
                  <TableCell className="text-secondary-foreground">
                    {bill.discountCategory ?? "—"}
                  </TableCell>
                  <TableCell className="text-foreground">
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
                  <TableCell className="whitespace-nowrap">
                    <div className="text-xs text-secondary-foreground tabular-nums">
                      {formatIstDateTime(bill.createdAt)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {PAYMENT_MODE_LABELS[bill.paymentMode]}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-foreground tabular-nums">
                    {formatPaise(bill.netPaise)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-secondary-foreground tabular-nums">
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
                      <span className="text-muted-foreground">
                        {formatPaise(0)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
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
                      <StatusDot tone="ok" label="Paid" />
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
