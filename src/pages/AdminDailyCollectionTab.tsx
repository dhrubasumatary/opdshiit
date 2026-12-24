import { useState } from "react";
import { useConvex, usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from "../../convex/lib/constants";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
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
  // Neutralize spreadsheet formula prefixes (CSV injection guard).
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

      // UTF-8 BOM ensures Excel on Windows displays ₹ / accented names cleanly.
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
    <div className="space-y-4">
      {/* IST date controls + CSV export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={businessDate === todayIst ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setBusinessDate(todayIst)}
            className={cn(businessDate === todayIst && "text-[#111C21]")}
          >
            Today
          </Button>
          <Button
            variant={businessDate === yesterdayIst ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setBusinessDate(yesterdayIst)}
            className={cn(businessDate === yesterdayIst && "text-[#111C21]")}
          >
            Yesterday
          </Button>
          <Input
            type="date"
            value={businessDate}
            onChange={(e) => {
              if (e.target.value) setBusinessDate(e.target.value);
            }}
            aria-label="Collection date (IST)"
            className="h-8 w-[155px] tabular-nums text-[13px]"
          />
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={!canExport}
          onClick={() => void exportCsv()}
        >
          {exporting ? "Exporting..." : "Export CSV"}
        </Button>
      </div>

      {/* O(1) Summary strip */}
      <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        {summary === undefined ? (
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="opd-skel h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-y divide-[#DCE2E6] sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:grid-cols-6">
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
              label="Due created"
              value={formatPaise(summary.duePaise)}
              tone={summary.duePaise > 0 ? "amber" : "normal"}
            />
            <SummaryCell
              label="Cancelled"
              value={formatPaise(summary.cancelledPaise)}
              sub={`${summary.cancelledCount} bill${summary.cancelledCount === 1 ? "" : "s"}`}
              tone={summary.cancelledCount > 0 ? "red" : "normal"}
            />
          </div>
        )}
      </section>

      {/* Payment mode breakdown */}
      {summary && (
        <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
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
                    className="text-right tabular-nums text-[#111C21] whitespace-nowrap"
                  >
                    {formatPaise(summary.byPaymentMode[mode])}
                  </TableCell>
                ))}
                <TableCell className="text-right tabular-nums font-semibold text-[#111C21] whitespace-nowrap">
                  {formatPaise(summary.totalCollectedPaise)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </section>
      )}

      {/* Day ledger tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { value: "all", label: "All bills" },
            { value: "discounts", label: "Discounts" },
            { value: "due_payments", label: "Due payments" },
            { value: "pending_dues", label: "Pending dues" },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.value}
            variant={ledgerTab === tab.value ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setLedgerTab(tab.value)}
            className={cn(ledgerTab === tab.value && "text-[#111C21]")}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* All bills */}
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

      {/* Discounts */}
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

      {/* Due payments collected today */}
      {ledgerTab === "due_payments" && (
        <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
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
                    <TableCell colSpan={5} className="py-8 text-center text-[#64747C]">
                      No due settlements collected on this IST date.
                    </TableCell>
                  </TableRow>
                )}
              {duePayments.map((pay) => (
                <TableRow key={pay._id}>
                  <TableCell className="tabular-nums text-[#64747C] whitespace-nowrap">
                    {formatIstDateTime(pay.createdAt)}
                  </TableCell>
                  <TableCell className="tabular-nums font-medium text-[#111C21]">
                    {pay.billNo}
                  </TableCell>
                  <TableCell className="text-[#43535B]">
                    {PAYMENT_MODE_LABELS[pay.paymentMode]}
                    {pay.paymentRef ? ` · ${pay.paymentRef}` : ""}
                  </TableCell>
                  <TableCell className="text-[#43535B]">
                    {pay.collectedByName}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                    {formatPaise(pay.amountPaise)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {duePaymentsStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-[#DCE2E6] py-3">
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

      {/* Pending dues (oldest first across all dates) */}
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
  tone?: "normal" | "amber" | "red";
}) {
  return (
    <div className="px-4 py-3.5 tabular-nums">
      <div className="text-[12px] font-medium text-[#64747C]">{label}</div>
      <div
        className={cn(
          "mt-1 text-[16px] leading-6 font-semibold whitespace-nowrap",
          tone === "amber"
            ? "text-[#9A3D08]"
            : tone === "red"
              ? "text-[#B42318]"
              : "text-[#111C21]"
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[12px] text-[#64747C]">{sub}</div>}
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
    <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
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
                <TableHead>Status</TableHead>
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
              <TableCell colSpan={colSpan} className="py-8 text-center text-[#64747C]">
                {emptyText}
              </TableCell>
            </TableRow>
          )}

          {bills.map((bill) => (
            <TableRow key={bill._id}>
              <TableCell className="tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                {bill.billNo}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <div className="text-[#111C21]">{bill.patientSnapshot.fullName}</div>
                <div className="tabular-nums text-[12px] text-[#64747C] whitespace-nowrap">
                  {bill.patientSnapshot.uhid}
                </div>
              </TableCell>

              {showDiscountColumns ? (
                <>
                  <TableCell className="text-right tabular-nums text-[#9A3D08] whitespace-nowrap">
                    {formatPaise(bill.discountPaise)}
                  </TableCell>
                  <TableCell className="text-[#43535B]">
                    {bill.discountCategory ?? "—"}
                  </TableCell>
                  <TableCell className="text-[#111C21]">
                    {bill.discountApprover ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                    {formatPaise(bill.netPaise)}
                  </TableCell>
                  <TableCell>
                    {bill.status === "cancelled" ? (
                      <Badge variant="destructive">Cancelled</Badge>
                    ) : bill.status === "partial" ? (
                      <Badge variant="warning">Partial</Badge>
                    ) : (
                      <span className="text-[#111C21]">Paid</span>
                    )}
                  </TableCell>
                </>
              ) : (
                <>
                  <TableCell className="whitespace-nowrap">
                    <div className="tabular-nums text-[13px] text-[#43535B]">
                      {formatIstDateTime(bill.createdAt)}
                    </div>
                    <div className="text-[12px] text-[#64747C]">
                      {PAYMENT_MODE_LABELS[bill.paymentMode]}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[#111C21] whitespace-nowrap">
                    {formatPaise(bill.netPaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[#43535B] whitespace-nowrap">
                    {formatPaise(bill.receivedPaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {bill.status === "cancelled" ? (
                      <span className="text-[#64747C]">—</span>
                    ) : bill.duePaise > 0 ? (
                      <span className="font-medium text-[#9A3D08]">
                        {formatPaise(bill.duePaise)}
                      </span>
                    ) : (
                      <span className="text-[#64747C]">{formatPaise(0)}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {bill.status === "cancelled" ? (
                      <Badge variant="destructive">Cancelled</Badge>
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
                      <span className="text-[#64747C]">Paid</span>
                    )}
                  </TableCell>
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {canLoadMore && (
        <div className="flex justify-center border-t border-[#DCE2E6] py-3">
          <Button variant="outline" size="sm" onClick={onLoadMore}>
            Load more
          </Button>
        </div>
      )}
    </section>
  );
}
