import { MoreHorizontal, ReceiptText } from "lucide-react";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { formatIstDateTime, formatPaise } from "../../lib/format";
import { EmptyState } from "../EmptyState";
import { OrderStageStatus } from "../OrderStageStatus";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Skeleton } from "../ui/skeleton";
import { StatusDot } from "../ui/status-dot";

export type BillReportSummary = {
  total: number;
  signed: number;
  draft: number;
  pending: number;
  pendingSample?: number;
  sampleCollected?: number;
  hasOnlyDirectOrders?: boolean;
  cancelled: number;
};

export function RecentBillsSection({
  recentBills,
  recentBillsStatus,
  reportSummaries,
  showAllBills,
  setShowAllBills,
  onLoadMoreBills,
  isOffline,
  onPrint,
  onPrintSignedReports,
  onCollectDue,
  onRequestCancel,
  hideHeading = false,
}: {
  recentBills: Doc<"bills">[];
  recentBillsStatus: string;
  reportSummaries?: Record<string, BillReportSummary>;
  showAllBills: boolean;
  setShowAllBills: (updater: (v: boolean) => boolean) => void;
  onLoadMoreBills: () => void;
  isOffline: boolean;
  onPrint: (billId: Id<"bills">) => void;
  onPrintSignedReports?: (labNo: string) => void;
  onCollectDue: (bill: Doc<"bills">) => void;
  onRequestCancel: (bill: Doc<"bills">) => void;
  hideHeading?: boolean;
}) {
  const visibleBills = showAllBills ? recentBills : recentBills.slice(0, 3);

  return (
    <section className="space-y-1">
      {(!hideHeading || recentBills.length > 3) && (
        <div className="flex items-center justify-between px-0.5 pb-1">
          {!hideHeading ? (
            <h2 className="text-xs font-medium text-muted-foreground tabular-nums">
              Recent bills ({recentBills.length}
              {recentBillsStatus === "CanLoadMore" ? "+" : ""})
            </h2>
          ) : (
            <span />
          )}
          {recentBills.length > 3 && (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => setShowAllBills((v) => !v)}
            >
              {showAllBills ? "Show fewer" : "View all"}
            </Button>
          )}
        </div>
      )}

      <div className="divide-y divide-border/60 border-t border-border/60">
        {recentBillsStatus === "LoadingFirstPage" ? (
          <div className="space-y-3 py-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : recentBills.length === 0 ? (
          <EmptyState icon={ReceiptText} title="No bills yet" className="py-6" />
        ) : (
          visibleBills.map((bill) => {
            const hasDue = bill.status === "partial" && bill.duePaise > 0;
            const canCancel = bill.status !== "cancelled";
            const repSummary =
              bill.labNo && reportSummaries ? reportSummaries[bill.labNo] : undefined;
            const hasSignedReports = Boolean(
              repSummary && repSummary.signed > 0 && bill.labNo && onPrintSignedReports
            );
            const isOpdOnly = !bill.labNo;

            const primaryAction = hasDue
              ? "collect"
              : hasSignedReports
                ? "reports"
                : "print";

            return (
              <div
                key={bill._id}
                className="flex flex-col gap-2 py-2.5 text-sm transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="opd-mono whitespace-nowrap text-xs font-medium text-foreground">
                      {bill.billNo}
                    </span>
                    <span className="whitespace-nowrap font-medium text-foreground tabular-nums">
                      {formatPaise(bill.netPaise)}
                    </span>
                    {bill.status === "cancelled" ? (
                      <StatusDot tone="crit" label="Cancelled" />
                    ) : hasDue ? (
                      <span className="whitespace-nowrap text-xs font-medium text-warning tabular-nums">
                        Due {formatPaise(bill.duePaise)}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Paid</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                    <span className="whitespace-nowrap">
                      {formatIstDateTime(bill.createdAt)}
                      {bill.labNo ? ` · ${bill.labNo}` : ""}
                    </span>
                    {bill.status !== "cancelled" && (
                      <OrderStageStatus
                        opdOnly={isOpdOnly}
                        total={repSummary?.total ?? 0}
                        signed={repSummary?.signed ?? 0}
                        draft={repSummary?.draft ?? 0}
                        pendingSample={repSummary?.pendingSample ?? repSummary?.pending ?? 0}
                        sampleCollected={repSummary?.sampleCollected ?? 0}
                        hasOnlyDirectOrders={repSummary?.hasOnlyDirectOrders}
                      />
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {primaryAction === "collect" ? (
                    <Button
                      type="button"
                      variant="warning"
                      size="sm"
                      disabled={isOffline}
                      onClick={() => onCollectDue(bill)}
                    >
                      Collect due
                    </Button>
                  ) : primaryAction === "reports" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onPrintSignedReports!(bill.labNo!)}
                      className="border-success-border bg-success-bg text-success hover:bg-success-bg/80 hover:text-success"
                    >
                      Reports ({repSummary!.signed}/{repSummary!.total})
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onPrint(bill._id)}
                    >
                      Print
                    </Button>
                  )}

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={false}
                        aria-label={`More actions for ${bill.billNo}`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {primaryAction !== "print" && (
                        <DropdownMenuItem onSelect={() => onPrint(bill._id)}>
                          Print receipt
                        </DropdownMenuItem>
                      )}
                      {primaryAction !== "reports" && hasSignedReports && (
                        <DropdownMenuItem
                          onSelect={() => onPrintSignedReports!(bill.labNo!)}
                        >
                          Print reports ({repSummary!.signed}/{repSummary!.total})
                        </DropdownMenuItem>
                      )}
                      {primaryAction !== "collect" && hasDue && (
                        <DropdownMenuItem
                          disabled={isOffline}
                          onSelect={() => onCollectDue(bill)}
                        >
                          Collect due
                        </DropdownMenuItem>
                      )}
                      {canCancel && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={isOffline}
                            onSelect={() => onRequestCancel(bill)}
                          >
                            Cancel bill
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showAllBills && recentBillsStatus === "CanLoadMore" && (
        <Button variant="ghost" size="sm" onClick={onLoadMoreBills}>
          Load more
        </Button>
      )}
    </section>
  );
}
