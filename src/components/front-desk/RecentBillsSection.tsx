import { MoreHorizontal } from "lucide-react";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { formatIstDateTime, formatPaise } from "../../lib/format";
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

export function RecentBillsSection({
  recentBills,
  recentBillsStatus,
  showAllBills,
  setShowAllBills,
  onLoadMoreBills,
  isOffline,
  onPrint,
  onCollectDue,
  onRequestCancel,
}: {
  recentBills: Doc<"bills">[];
  recentBillsStatus: string;
  showAllBills: boolean;
  setShowAllBills: (updater: (v: boolean) => boolean) => void;
  onLoadMoreBills: () => void;
  isOffline: boolean;
  onPrint: (billId: Id<"bills">) => void;
  onCollectDue: (bill: Doc<"bills">) => void;
  onRequestCancel: (bill: Doc<"bills">) => void;
}) {
  const visibleBills = showAllBills ? recentBills : recentBills.slice(0, 3);

  return (
    <section className="space-y-2 border-t border-border pt-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-secondary-foreground tabular-nums">
          Recent bills ({recentBills.length}
          {recentBillsStatus === "CanLoadMore" ? "+" : ""})
        </h2>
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

      {recentBillsStatus === "LoadingFirstPage" ? (
        <Skeleton className="h-12 w-full" />
      ) : recentBills.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">
          No previous bills for this patient.
        </p>
      ) : (
        <div className="divide-y divide-border border-y border-border">
          {visibleBills.map((bill) => {
            const hasDue = bill.status === "partial" && bill.duePaise > 0;
            const canCancel = bill.status !== "cancelled";
            return (
              <div
                key={bill._id}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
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
                    ) : bill.status === "partial" ? (
                      <StatusDot
                        tone="warn"
                        label={`Due ${formatPaise(bill.duePaise)}`}
                      />
                    ) : (
                      <StatusDot tone="ok" label="Paid" />
                    )}
                  </div>
                  <div className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                    {formatIstDateTime(bill.createdAt)}
                    {bill.labNo ? ` · ${bill.labNo}` : ""}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onPrint(bill._id)}
                  >
                    Print
                  </Button>
                  {hasDue && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isOffline}
                      onClick={() => onCollectDue(bill)}
                      className="border-warning-border bg-warning-bg text-warning hover:bg-warning-hover hover:text-warning"
                    >
                      Collect due
                    </Button>
                  )}
                  {canCancel && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={isOffline}
                          aria-label={`More actions for ${bill.billNo}`}
                        >
                          <MoreHorizontal className="size-4" strokeWidth={1.6} />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onPrint(bill._id)}>
                          View / print receipt
                        </DropdownMenuItem>
                        {hasDue && (
                          <DropdownMenuItem onSelect={() => onCollectDue(bill)}>
                            Collect due
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => onRequestCancel(bill)}
                        >
                          Cancel bill
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAllBills && recentBillsStatus === "CanLoadMore" && (
        <Button variant="outline" size="sm" onClick={onLoadMoreBills}>
          Load more bills
        </Button>
      )}
    </section>
  );
}
