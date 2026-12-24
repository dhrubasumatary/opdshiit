import { useEffect, useMemo, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  ORDER_STATUS_LABELS,
  WORKLIST_DEPARTMENTS,
  type OrderStatusValue,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { useIsOffline } from "../components/OfflineBanner";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { getIstBusinessDate } from "../lib/format";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";

type StatusFilter = "all" | Exclude<OrderStatusValue, "cancelled">;

const STATUS_TABS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending_sample", label: "Pending sample" },
  { value: "sample_collected", label: "Collected" },
  { value: "draft_entered", label: "Draft" },
  { value: "signed_off", label: "Signed" },
];

function getYesterdayIst(todayIst: string): string {
  const base = Date.parse(`${todayIst}T00:00:00+05:30`);
  return getIstBusinessDate(base - 24 * 60 * 60 * 1000);
}

export function WorklistPage() {
  const me = useQuery(api.users.me);
  const isOffline = useIsOffline();
  const todayIst = useIstToday();
  const yesterdayIst = useMemo(() => getYesterdayIst(todayIst), [todayIst]);

  const [businessDate, setBusinessDate] = useState(todayIst);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [statusInitialized, setStatusInitialized] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState<
    "all" | ServiceDepartmentValue
  >("all");
  const [searchTerm, setSearchTerm] = useState("");

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyLabNo, setBusyLabNo] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);

  // Role-sensible default status tab once user loads:
  // lab starts on Pending sample; doctor starts on Draft; admin starts on All.
  useEffect(() => {
    if (!me || statusInitialized) return;
    if (me.role === "lab") {
      setStatusFilter("pending_sample");
    } else if (me.role === "doctor") {
      setStatusFilter("draft_entered");
    } else {
      setStatusFilter("all");
    }
    setStatusInitialized(true);
  }, [me, statusInitialized]);

  const trimmedSearch = searchTerm.trim();
  const isSearching = trimmedSearch.length >= 2;

  const queryArgs = {
    businessDate,
    status: statusFilter === "all" ? undefined : statusFilter,
    department: departmentFilter === "all" ? undefined : departmentFilter,
  };

  const {
    results: pagedOrders,
    status: listStatus,
    loadMore,
  } = usePaginatedQuery(
    api.orders.listWorklist,
    statusInitialized && !isSearching ? queryArgs : "skip",
    { initialNumItems: 25 }
  );

  const searchResults = useQuery(
    api.orders.searchWorklist,
    statusInitialized && isSearching ? { term: trimmedSearch, businessDate } : "skip"
  );

  const orders = isSearching ? searchResults ?? [] : pagedOrders;

  const collectSample = useMutation(api.orders.collectSample);
  const collectLabSamples = useMutation(api.orders.collectLabSamples);

  const canCollectAll = me?.role === "lab" || me?.role === "admin";
  const isDoctor = me?.role === "doctor";

  function canStartOrder(order: Doc<"orders">): boolean {
    if (canCollectAll) return true;
    return (
      isDoctor &&
      (order.department === "radiology" || order.department === "procedure")
    );
  }

  // Count pending orders per labNo in the currently loaded page to show quick batch action.
  const pendingCountByLab = useMemo(() => {
    const map = new Map<string, number>();
    for (const order of orders) {
      if (order.status === "pending_sample") {
        map.set(order.labNo, (map.get(order.labNo) ?? 0) + 1);
      }
    }
    return map;
  }, [orders]);

  function showNotice(kind: "success" | "error", text: string) {
    setNotice({ kind, text, nonce: Date.now() });
  }

  async function handleCollectOne(order: Doc<"orders">) {
    if (isOffline) return;
    setNotice(null);
    setBusyOrderId(order._id);
    try {
      await collectSample({
        orderId: order._id,
        expectedVersion: order.version,
      });
      showNotice(
        "success",
        `Sample collected for ${order.serviceCode} (${order.labNo}).`
      );
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not collect sample."));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleCollectLab(labNo: string) {
    if (isOffline) return;
    setNotice(null);
    setBusyLabNo(labNo);
    try {
      const res = await collectLabSamples({ labNo });
      showNotice(
        "success",
        `Collected ${res.collectedCount} sample${res.collectedCount === 1 ? "" : "s"} for ${labNo}.`
      );
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not collect samples."));
    } finally {
      setBusyLabNo(null);
    }
  }

  function clearFilters() {
    setBusinessDate(todayIst);
    setStatusFilter("all");
    setDepartmentFilter("all");
    setSearchTerm("");
  }

  const loading =
    !statusInitialized ||
    (isSearching
      ? searchResults === undefined
      : listStatus === "LoadingFirstPage");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE2E6]">
        <div className="flex flex-wrap items-center gap-6">
          <h1 className="pb-3 text-[20px] leading-[28px] font-semibold text-[#111C21]">
            Worklist
          </h1>

          <div
            className="flex flex-wrap items-center gap-1"
            role="tablist"
            aria-label="Order status filter"
          >
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.value}
                onClick={() => setStatusFilter(tab.value)}
                className={cn(
                  "border-b-2 px-2.5 pb-3 pt-1 text-[14px] font-medium whitespace-nowrap transition-colors duration-[120ms] cursor-pointer",
                  statusFilter === tab.value
                    ? "border-[#0B5D6B] text-[#111C21]"
                    : "border-transparent text-[#43535B] hover:text-[#111C21]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Date, search, and department filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={businessDate === todayIst ? "secondary" : "ghost"}
            size="sm"
            disabled={isSearching}
            onClick={() => setBusinessDate(todayIst)}
            className={cn(businessDate === todayIst && "text-[#111C21]")}
          >
            Today
          </Button>
          <Button
            variant={businessDate === yesterdayIst ? "secondary" : "ghost"}
            size="sm"
            disabled={isSearching}
            onClick={() => setBusinessDate(yesterdayIst)}
            className={cn(businessDate === yesterdayIst && "text-[#111C21]")}
          >
            Yesterday
          </Button>
          <Input
            type="date"
            value={businessDate}
            disabled={isSearching}
            onChange={(e) => {
              if (e.target.value) setBusinessDate(e.target.value);
            }}
            aria-label="Business date (IST)"
            className="h-8 w-[150px] tabular-nums text-[13px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Lab No, UHID, name, or test"
            aria-label="Search orders by Lab No, UHID, patient name, or test"
            className="h-8 w-[240px] text-[13px]"
          />

          <Select
            value={departmentFilter}
            disabled={isSearching}
            onValueChange={(value) =>
              setDepartmentFilter(value as "all" | ServiceDepartmentValue)
            }
          >
            <SelectTrigger className="h-8 w-[165px] text-[13px]" aria-label="Filter by department">
              <SelectValue placeholder="All departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All departments</SelectItem>
              {WORKLIST_DEPARTMENTS.map((dept) => (
                <SelectItem key={dept} value={dept}>
                  {DEPARTMENT_LABELS[dept]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {notice && (
        <div
          key={notice.nonce}
          role={notice.kind === "error" ? "alert" : "status"}
          className={cn(
            "rounded-[6px] border px-4 py-2 text-[14px]",
            notice.kind === "error"
              ? "border-[#F3C4C0] bg-[#FDF2F2] text-[#B42318]"
              : "opd-feedback-wash border-[#DCE2E6] bg-white text-[#111C21]"
          )}
        >
          {notice.text}
        </div>
      )}

      <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Lab No</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Test</TableHead>
              <TableHead>Sample</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading &&
              Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index} className="hover:bg-transparent">
                  <TableCell colSpan={6}>
                    <div className="opd-skel h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {!loading && orders.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="py-10 text-center">
                  <div className="flex flex-col items-center gap-2 text-[14px] text-[#64747C]">
                    <span>No orders match these filters.</span>
                    <Button variant="link" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )}

            {orders.map((order) => {
              const labPendingCount = pendingCountByLab.get(order.labNo) ?? 0;
              const isBusy =
                busyOrderId === order._id || busyLabNo === order.labNo;

              return (
                <TableRow key={order._id}>
                  <TableCell className="tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                    {order.labNo}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-[#111C21]">
                      {order.patientSnapshot.fullName}
                    </div>
                    <div className="tabular-nums text-[12px] text-[#64747C] whitespace-nowrap">
                      {order.patientSnapshot.ageLabel} /{" "}
                      {formatGenderShort(order.patientSnapshot.gender)} ·{" "}
                      {order.patientSnapshot.uhid}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-[#111C21]">{order.serviceName}</div>
                    <div className="text-[12px] text-[#64747C]">
                      {order.serviceCode} · {DEPARTMENT_LABELS[order.department]}
                    </div>
                  </TableCell>
                  <TableCell className="text-[#43535B] whitespace-nowrap">
                    {order.sampleType ?? "—"}
                  </TableCell>
                  <TableCell>
                    {order.status === "cancelled" ? (
                      <Badge variant="destructive" className="opd-status-fade">
                        {ORDER_STATUS_LABELS[order.status]}
                      </Badge>
                    ) : (
                      <span className="opd-status-fade text-[#111C21] whitespace-nowrap">
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {order.status === "pending_sample" && canStartOrder(order) && (
                      <div className="flex justify-end items-center gap-3">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isOffline || isBusy}
                          onClick={() => void handleCollectOne(order)}
                        >
                          {busyOrderId === order._id
                            ? "Collecting..."
                            : order.department === "radiology" ||
                                order.department === "procedure"
                              ? "Start"
                              : "Collect sample"}
                        </Button>
                        {canCollectAll && labPendingCount > 1 && (
                          <Button
                            variant="link"
                            size="sm"
                            disabled={isOffline || isBusy}
                            onClick={() => void handleCollectLab(order.labNo)}
                          >
                            All ({labPendingCount})
                          </Button>
                        )}
                      </div>
                    )}
                    {order.status === "pending_sample" && !canStartOrder(order) && (
                      <span className="text-[13px] text-[#64747C]">
                        Awaiting sample
                      </span>
                    )}
                    {(order.status === "sample_collected" ||
                      order.status === "draft_entered") && (
                      <Button variant="link" size="sm" asChild>
                        <Link to={`/result-entry?orderId=${order._id}`}>
                          Open result
                        </Link>
                      </Button>
                    )}
                    {order.status === "signed_off" && (
                      <Button variant="link" size="sm" asChild>
                        <Link to={`/result-entry?orderId=${order._id}`}>
                          View / Print
                        </Link>
                      </Button>
                    )}
                    {order.status === "cancelled" && (
                      <span className="text-[13px] text-[#64747C]">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        {!isSearching && listStatus === "CanLoadMore" && (
          <div className="flex justify-center border-t border-[#DCE2E6] py-3">
            <Button variant="outline" size="sm" onClick={() => loadMore(25)}>
              Load more
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
