import { useState } from "react";
import { useConvex, usePaginatedQuery, useQuery } from "convex/react";
import { Download } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from "../../convex/lib/constants";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { SegmentedControl } from "../components/ui/segmented-control";
import { StatusDot } from "../components/ui/status-dot";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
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

  return (
    <div className="space-y-6">
      {/* Date controls + CSV export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {ledgerTab === "pending_dues" ? (
          <div className="text-[13px] text-[#57534E]">
            Showing all unpaid partial bills across all dates (oldest first).
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="Quick date"
              size="sm"
              value={
                businessDate === todayIst
                  ? "today"
                  : businessDate === yesterdayIst
                    ? "yesterday"
                    : "custom"
              }
              onChange={(val) => {
                if (val === "today") setBusinessDate(todayIst);
                if (val === "yesterday") setBusinessDate(yesterdayIst);
              }}
              options={[
                { value: "today", label: "Today" },
                { value: "yesterday", label: "Yesterday" },
              ]}
            />
            <Input
              type="date"
              value={businessDate}
              onChange={(e) => {
                if (e.target.value) setBusinessDate(e.target.value);
              }}
              aria-label="Collection date (IST)"
              className="h-8 w-[150px] tabular-nums text-[13px]"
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

      {/* Flat hairline-separated KPI summary strip */}
      <section className="border-y border-[#E8E5DF] bg-[#FCFBFA]">
        {summary === undefined ? (
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="opd-skel h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-y divide-[#E8E5DF] sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:grid-cols-6">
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
        )}
      </section>

      {/* Payment mode breakdown */}
      {summary && (
        <section className="border-y border-[#E8E5DF] bg-white">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {PAYMENT_MODES.map((mode) => (
                  <TableHead key={mode} className="text-right">
                    {PAYMENT_MODE_LABELS[mode]}
                  </TableHead>
                ))}
                <TableHead className="text-right">Total collected</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className="hover:bg-transparent">
                {PAYMENT_MODES.map((mode) => (
                  <TableCell
                    key={mode}
                    className="text-right tabular-nums text-[#1C1917] whitespace-nowrap"
                  >
                    {formatPaise(summary.byPaymentMode[mode])}
                  </TableCell>
                ))}
                <TableCell className="text-right tabular-nums font-semibold text-[#1C1917] whitespace-nowrap">
                  {formatPaise(summary.totalCollectedPaise)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </section>
      )}

      {/* Day ledger tabs */}
      <SegmentedControl
        ariaLabel="Collection ledger view"
        size="sm"
        value={ledgerTab}
        onChange={setLedgerTab}
        options={[
          { value: "all", label: "All bills" },
          { value: "discounts", label: "Discounts" },
          { value: "due_payments", label: "Due payments" },
          { value: "pending_dues", label: "Pending dues" },
        ]}
      />

      {ledgerTab === "all" && (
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
      )}

      {ledgerTab === "discounts" && (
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
      )}

      {ledgerTab === "due_payments" && (
        <section className="border-y border-[#E8E5DF] bg-white">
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
                      <div className="opd-skel h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {duePaymentsStatus !== "LoadingFirstPage" &&
                duePayments.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5} className="py-10 text-center text-[#6B655E]">
                      No due settlements collected on this IST date.
                    </TableCell>
                  </TableRow>
                )}
              {duePayments.map((pay) => (
                <TableRow key={pay._id}>
                  <TableCell className="tabular-nums text-[13px] text-[#6B655E] whitespace-nowrap">
                    {formatIstDateTime(pay.createdAt)}
                  </TableCell>
                  <TableCell className="opd-mono text-[12px] font-medium text-[#1C1917] whitespace-nowrap">
                    {pay.billNo}
                  </TableCell>
                  <TableCell className="text-[#57534E]">
                    {PAYMENT_MODE_LABELS[pay.paymentMode]}
                    {pay.paymentRef ? ` · ${pay.paymentRef}` : ""}
                  </TableCell>
                  <TableCell className="text-[#57534E]">
                    {pay.collectedByName}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium text-[#1C1917] whitespace-nowrap">
                    {formatPaise(pay.amountPaise)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {duePaymentsStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-[#E8E5DF] py-3">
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
      )}

      {ledgerTab === "pending_dues" && (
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
      )}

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
      <div className="text-[12px] font-medium text-[#6B655E]">{label}</div>
      <div
        className={cn(
          "mt-1 text-[18px] leading-6 font-medium tracking-[-0.01em] whitespace-nowrap",
          tone === "warn"
            ? "text-[#7C4A03]"
            : tone === "crit"
              ? "text-[#8E2420]"
              : "text-[#1C1917]"
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[12px] text-[#6B655E]">{sub}</div>}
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
    <section className="border-y border-[#E8E5DF] bg-white">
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
                  <div className="opd-skel h-6 w-full" />
                </TableCell>
              </TableRow>
            ))}

          {!loading && bills.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={colSpan} className="py-10 text-center text-[#6B655E]">
                {emptyText}
              </TableCell>
            </TableRow>
          )}

          {bills.map((bill) => (
            <TableRow key={bill._id}>
              <TableCell className="opd-mono text-[12px] font-medium text-[#1C1917] whitespace-nowrap">
                {bill.billNo}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <div className="text-[#1C1917]">{bill.patientSnapshot.fullName}</div>
                <div className="opd-mono text-[11px] text-[#6B655E] whitespace-nowrap">
                  {bill.patientSnapshot.uhid}
                </div>
              </TableCell>

              {showDiscountColumns ? (
                <>
                  <TableCell className="text-right tabular-nums text-[#7C4A03] whitespace-nowrap">
                    {formatPaise(bill.discountPaise)}
                  </TableCell>
                  <TableCell className="text-[#57534E]">
                    {bill.discountCategory ?? "—"}
                  </TableCell>
                  <TableCell className="text-[#1C1917]">
                    {bill.discountApprover ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium text-[#1C1917] whitespace-nowrap">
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
                    <div className="tabular-nums text-[13px] text-[#57534E]">
                      {formatIstDateTime(bill.createdAt)}
                    </div>
                    <div className="text-[12px] text-[#6B655E]">
                      {PAYMENT_MODE_LABELS[bill.paymentMode]}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[#1C1917] whitespace-nowrap">
                    {formatPaise(bill.netPaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[#57534E] whitespace-nowrap">
                    {formatPaise(bill.receivedPaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {bill.status === "cancelled" ? (
                      <span className="text-[#6B655E]">—</span>
                    ) : bill.duePaise > 0 ? (
                      <span className="font-medium text-[#7C4A03]">
                        {formatPaise(bill.duePaise)}
                      </span>
                    ) : (
                      <span className="text-[#6B655E]">{formatPaise(0)}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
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
        <div className="flex justify-center border-t border-[#E8E5DF] py-3">
          <Button variant="outline" size="sm" onClick={onLoadMore}>
            Load more
          </Button>
        </div>
      )}
    </section>
  );
}
