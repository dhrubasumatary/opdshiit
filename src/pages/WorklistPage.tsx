import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Search } from "lucide-react";
import { useNavigate } from "react-router";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  ORDER_STATUS_LABELS,
  WORKLIST_DEPARTMENTS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { useIsOffline } from "../components/OfflineBanner";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { SegmentedControl } from "../components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { StatusDot } from "../components/ui/status-dot";
import { getIstBusinessDate } from "../lib/format";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { orderStatusTone, ResultEntryWorkspace } from "./ResultEntryPage";

type BucketKey = "now" | "waiting" | "done";

function getYesterdayIst(todayIst: string): string {
  const base = Date.parse(`${todayIst}T00:00:00+05:30`);
  return getIstBusinessDate(base - 24 * 60 * 60 * 1000);
}

function formatBucketCount(count: number, capped?: boolean): number {
  void capped;
  return count;
}

export function WorklistPage() {
  const me = useQuery(api.users.me);
  const isOffline = useIsOffline();
  const navigate = useNavigate();
  const todayIst = useIstToday();
  const yesterdayIst = useMemo(() => getYesterdayIst(todayIst), [todayIst]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pinnedOrderIdRef = useRef<Id<"orders"> | null>(null);

  const [businessDate, setBusinessDate] = useState(todayIst);
  const [bucket, setBucket] = useState<BucketKey>("now");
  const [bucketInitialized, setBucketInitialized] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState<
    "all" | ServiceDepartmentValue
  >("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<Id<"orders"> | null>(
    null
  );
  const [editorDirty, setEditorDirty] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyLabNo, setBusyLabNo] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!me || bucketInitialized) return;
    if (me.role === "lab") {
      setBucket("waiting");
    } else {
      setBucket("now");
    }
    setBucketInitialized(true);
  }, [me, bucketInitialized]);

  const trimmedSearch = searchTerm.trim();
  const isSearching = trimmedSearch.length >= 2;
  const deptArg = departmentFilter === "all" ? undefined : departmentFilter;

  // Bounded server-indexed counts per bucket (accurate beyond 50 orders/day).
  const bucketCounts = useQuery(
    api.orders.getWorklistCounts,
    bucketInitialized ? { businessDate, department: deptArg } : "skip"
  );

  // Server-indexed paginated queries per active bucket status (zero client-side slicing).
  const waitingQuery = usePaginatedQuery(
    api.orders.listWorklist,
    bucketInitialized && !isSearching && bucket === "waiting"
      ? { businessDate, department: deptArg, status: "pending_sample" }
      : "skip",
    { initialNumItems: 30 }
  );
  const collectedQuery = usePaginatedQuery(
    api.orders.listWorklist,
    bucketInitialized && !isSearching && bucket === "now"
      ? { businessDate, department: deptArg, status: "sample_collected" }
      : "skip",
    { initialNumItems: 30 }
  );
  const draftQuery = usePaginatedQuery(
    api.orders.listWorklist,
    bucketInitialized && !isSearching && bucket === "now"
      ? { businessDate, department: deptArg, status: "draft_entered" }
      : "skip",
    { initialNumItems: 30 }
  );
  const signedQuery = usePaginatedQuery(
    api.orders.listWorklist,
    bucketInitialized && !isSearching && bucket === "done"
      ? { businessDate, department: deptArg, status: "signed_off" }
      : "skip",
    { initialNumItems: 30 }
  );
  const cancelledQuery = usePaginatedQuery(
    api.orders.listWorklist,
    bucketInitialized && !isSearching && bucket === "done"
      ? { businessDate, department: deptArg, status: "cancelled" }
      : "skip",
    { initialNumItems: 30 }
  );

  const searchResults = useQuery(
    api.orders.searchWorklist,
    bucketInitialized && isSearching
      ? { term: trimmedSearch, businessDate }
      : "skip"
  );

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

  const visibleOrders = useMemo(() => {
    if (isSearching) return searchResults ?? [];
    if (bucket === "waiting") return waitingQuery.results;
    if (bucket === "now") {
      return [...draftQuery.results, ...collectedQuery.results].sort(
        (a, b) => b.createdAt - a.createdAt
      );
    }
    return [...signedQuery.results, ...cancelledQuery.results].sort(
      (a, b) => b.createdAt - a.createdAt
    );
  }, [
    isSearching,
    searchResults,
    bucket,
    waitingQuery.results,
    draftQuery.results,
    collectedQuery.results,
    signedQuery.results,
    cancelledQuery.results,
  ]);

  const pendingCountByLab = useMemo(() => {
    const map = new Map<string, number>();
    for (const order of visibleOrders) {
      if (order.status === "pending_sample") {
        map.set(order.labNo, (map.get(order.labNo) ?? 0) + 1);
      }
    }
    return map;
  }, [visibleOrders]);

  const canLoadMore = !isSearching && (
    (bucket === "waiting" && waitingQuery.status === "CanLoadMore") ||
    (bucket === "now" &&
      (collectedQuery.status === "CanLoadMore" ||
        draftQuery.status === "CanLoadMore")) ||
    (bucket === "done" &&
      (signedQuery.status === "CanLoadMore" ||
        cancelledQuery.status === "CanLoadMore"))
  );

  function loadMoreVisible() {
    if (bucket === "waiting" && waitingQuery.status === "CanLoadMore") {
      waitingQuery.loadMore(30);
    } else if (bucket === "now") {
      if (collectedQuery.status === "CanLoadMore") collectedQuery.loadMore(30);
      if (draftQuery.status === "CanLoadMore") draftQuery.loadMore(30);
    } else if (bucket === "done") {
      if (signedQuery.status === "CanLoadMore") signedQuery.loadMore(30);
      if (cancelledQuery.status === "CanLoadMore") cancelledQuery.loadMore(30);
    }
  }

  const loading =
    !bucketInitialized ||
    (isSearching
      ? searchResults === undefined
      : bucket === "waiting"
        ? waitingQuery.status === "LoadingFirstPage"
        : bucket === "now"
          ? collectedQuery.status === "LoadingFirstPage" ||
            draftQuery.status === "LoadingFirstPage"
          : signedQuery.status === "LoadingFirstPage" ||
            cancelledQuery.status === "LoadingFirstPage");

  const confirmLeaveEditor = useCallback((): boolean => {
    if (!editorDirty) return true;
    if (!window.confirm("You have unsaved report changes. Discard them?")) {
      return false;
    }
    setEditorDirty(false);
    return true;
  }, [editorDirty]);

  // Keep a valid active order selected in the desktop split pane.
  // Preserve `pinnedOrderIdRef` briefly when switching Waiting -> Now after collecting.
  useEffect(() => {
    const pinned = pinnedOrderIdRef.current;
    if (pinned) {
      if (visibleOrders.some((o) => o._id === pinned)) {
        pinnedOrderIdRef.current = null;
        if (selectedOrderId !== pinned) {
          setSelectedOrderId(pinned);
        }
        return;
      }
      if (loading) {
        return;
      }
      pinnedOrderIdRef.current = null;
    }

    if (visibleOrders.length === 0) {
      setSelectedOrderId(null);
      return;
    }
    if (
      selectedOrderId &&
      visibleOrders.some((o) => o._id === selectedOrderId)
    ) {
      return;
    }
    setSelectedOrderId(visibleOrders[0]._id);
  }, [visibleOrders, loading, selectedOrderId]);

  const queueNavRef = useRef({
    visibleOrders,
    selectedOrderId,
    confirmLeaveEditor,
  });
  queueNavRef.current = { visibleOrders, selectedOrderId, confirmLeaveEditor };

  useEffect(() => {
    function focusSearch() {
      searchInputRef.current?.focus();
    }
    function handleKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusSearch();
        return;
      }

      const key = event.key.toLowerCase();
      if (key !== "j" && key !== "k") return;

      const target = event.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.isContentEditable);

      if (!event.altKey && inEditable) return;

      const {
        visibleOrders: list,
        selectedOrderId: current,
        confirmLeaveEditor: canLeave,
      } = queueNavRef.current;
      if (list.length === 0) return;

      event.preventDefault();
      const idx = list.findIndex((o) => o._id === current);
      const nextIdx =
        key === "j"
          ? idx === -1
            ? 0
            : Math.min(list.length - 1, idx + 1)
          : idx === -1
            ? 0
            : Math.max(0, idx - 1);
      const targetOrder = list[nextIdx];
      if (!targetOrder || targetOrder._id === current) return;
      if (!canLeave()) return;
      setSelectedOrderId(targetOrder._id);
    }

    window.addEventListener("keydown", handleKey);
    window.addEventListener("opd:focus-search", focusSearch);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("opd:focus-search", focusSearch);
    };
  }, []);

  async function handleCollectOne(
    event: React.MouseEvent,
    order: Doc<"orders">
  ) {
    event.stopPropagation();
    if (isOffline) return;
    if (order._id !== selectedOrderId && !confirmLeaveEditor()) return;
    setNotice(null);
    setBusyOrderId(order._id);
    try {
      await collectSample({
        orderId: order._id,
        expectedVersion: order.version,
      });
      pinnedOrderIdRef.current = order._id;
      setSelectedOrderId(order._id);
      if (bucket === "waiting") {
        setBucket("now");
      }
      setNotice({
        kind: "success",
        text:
          order.department === "radiology" || order.department === "procedure"
            ? `Started ${order.serviceCode} (${order.labNo}).`
            : `Collected ${order.serviceCode} (${order.labNo}).`,
        nonce: Date.now(),
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: extractErrorMessage(err, "Could not collect sample."),
        nonce: Date.now(),
      });
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleCollectLab(
    event: React.MouseEvent,
    order: Doc<"orders">
  ) {
    event.stopPropagation();
    if (isOffline) return;
    if (order._id !== selectedOrderId && !confirmLeaveEditor()) return;
    setNotice(null);
    setBusyLabNo(order.labNo);
    try {
      const res = await collectLabSamples({ labNo: order.labNo });
      pinnedOrderIdRef.current = order._id;
      setSelectedOrderId(order._id);
      if (bucket === "waiting") {
        setBucket("now");
      }
      setNotice({
        kind: "success",
        text: `Collected ${res.collectedCount} sample${res.collectedCount === 1 ? "" : "s"} for ${order.labNo}.`,
        nonce: Date.now(),
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: extractErrorMessage(err, "Could not collect samples."),
        nonce: Date.now(),
      });
    } finally {
      setBusyLabNo(null);
    }
  }

  function nextOrderIdAfter(currentId: Id<"orders"> | null): Id<"orders"> | null {
    if (!currentId) return null;
    const candidates = visibleOrders.filter(
      (o) =>
        o._id !== currentId &&
        (o.status === "sample_collected" || o.status === "draft_entered")
    );
    return candidates[0]?._id ?? null;
  }

  const nextAfterSelected = nextOrderIdAfter(selectedOrderId);

  function handleSignedAndNext() {
    if (nextAfterSelected) {
      setSelectedOrderId(nextAfterSelected);
    }
  }

  function handleRowSelect(orderId: Id<"orders">) {
    if (orderId === selectedOrderId) return;
    if (!confirmLeaveEditor()) return;
    setSelectedOrderId(orderId);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      navigate(`/result-entry?orderId=${orderId}`);
    }
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)]">
      {/* Left 310px Queue Pane */}
      <aside className="flex min-h-0 flex-col border-r border-[#E8E5DF] bg-[#F8F7F4]">
        <div className="space-y-3 border-b border-[#E8E5DF] px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[18px] leading-6 font-semibold text-[#1C1917]">
              Worklist
            </h1>
            <Select
              value={departmentFilter}
              disabled={isSearching}
              onValueChange={(value) => {
                if (!confirmLeaveEditor()) return;
                setDepartmentFilter(value as "all" | ServiceDepartmentValue);
              }}
            >
              <SelectTrigger
                className="h-7 w-[140px] border-[#E8E5DF] bg-white px-2 text-[12px]"
                aria-label="Filter by department"
              >
                <SelectValue placeholder="All depts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All depts</SelectItem>
                {WORKLIST_DEPARTMENTS.map((dept) => (
                  <SelectItem key={dept} value={dept}>
                    {DEPARTMENT_LABELS[dept]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <SegmentedControl
            ariaLabel="Worklist bucket"
            size="sm"
            fullWidth
            value={bucket}
            onChange={(val) => {
              if (val === bucket && !isSearching) return;
              if (!confirmLeaveEditor()) return;
              setBucket(val);
              setSearchTerm("");
            }}
            options={[
              {
                value: "now",
                label: "Now",
                count: bucketCounts
                  ? formatBucketCount(bucketCounts.now, bucketCounts.nowCapped)
                  : undefined,
              },
              {
                value: "waiting",
                label: "Waiting",
                count: bucketCounts
                  ? formatBucketCount(
                      bucketCounts.waiting,
                      bucketCounts.waitingCapped
                    )
                  : undefined,
              },
              {
                value: "done",
                label: "Done",
                count: bucketCounts
                  ? formatBucketCount(
                      bucketCounts.done,
                      bucketCounts.doneCapped
                    )
                  : undefined,
              },
            ]}
          />

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#6B655E]"
              strokeWidth={1.6}
            />
            <Input
              ref={searchInputRef}
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Lab No, UHID, name, or test"
              aria-label="Search orders by Lab No, UHID, name, or test"
              className="h-8 bg-white pl-8 text-[13px]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSearching}
              onClick={() => {
                if (businessDate === todayIst) return;
                if (!confirmLeaveEditor()) return;
                setBusinessDate(todayIst);
              }}
              className={cn(
                "rounded-[5px] px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                businessDate === todayIst
                  ? "bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              )}
            >
              Today
            </button>
            <button
              type="button"
              disabled={isSearching}
              onClick={() => {
                if (businessDate === yesterdayIst) return;
                if (!confirmLeaveEditor()) return;
                setBusinessDate(yesterdayIst);
              }}
              className={cn(
                "rounded-[5px] px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                businessDate === yesterdayIst
                  ? "bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              )}
            >
              Yesterday
            </button>
            <Input
              type="date"
              value={businessDate}
              disabled={isSearching}
              onChange={(e) => {
                if (!e.target.value || e.target.value === businessDate) return;
                if (!confirmLeaveEditor()) return;
                setBusinessDate(e.target.value);
              }}
              aria-label="Business date (IST)"
              className="ml-auto h-7 w-[134px] bg-white px-2 tabular-nums text-[12px]"
            />
          </div>
        </div>

        {notice && (
          <div
            key={notice.nonce}
            role={notice.kind === "error" ? "alert" : "status"}
            className={cn(
              "border-b border-[#E8E5DF] px-4 py-2 text-[12px]",
              notice.kind === "error"
                ? "bg-[#FAEDEC] text-[#8E2420]"
                : "bg-[#ECF4F0] text-[#275A44]"
            )}
          >
            {notice.text}
          </div>
        )}

        {/* Compact 2-line queue rows */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-white">
          {loading ? (
            <div className="space-y-2.5 p-4" aria-busy="true">
              <div className="opd-skel h-12 w-full" />
              <div className="opd-skel h-12 w-full" />
              <div className="opd-skel h-12 w-full" />
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="px-5 py-10 text-center text-[13px] text-[#6B655E]">
              {isSearching
                ? `No orders matching "${trimmedSearch}".`
                : bucket === "now"
                  ? "No collected or draft orders right now."
                  : bucket === "waiting"
                    ? "No orders waiting for sample collection."
                    : "No completed or cancelled orders for this date."}
            </div>
          ) : (
            <div className="divide-y divide-[#E8E5DF]">
              {visibleOrders.map((order) => {
                const active = order._id === selectedOrderId;
                const labPendingCount = pendingCountByLab.get(order.labNo) ?? 0;
                const isBusy =
                  busyOrderId === order._id || busyLabNo === order.labNo;

                return (
                  <div
                    key={order._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleRowSelect(order._id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleRowSelect(order._id);
                      }
                    }}
                    className={cn(
                      "relative flex flex-col gap-1 px-4 py-3 text-left transition-colors duration-[120ms] cursor-pointer",
                      active
                        ? "bg-[#EDF4F3]"
                        : "bg-white hover:bg-[#F5F3EF]"
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 left-0 w-[2.5px] bg-[#1F5C58]"
                      />
                    )}

                    {/* Line 1: Patient + Age/Sex + Status dot */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-[13px] font-medium text-[#1C1917]">
                        {order.patientSnapshot.fullName}
                        <span className="ml-1.5 font-normal tabular-nums text-[#6B655E]">
                          {order.patientSnapshot.ageLabel} ·{" "}
                          {formatGenderShort(order.patientSnapshot.gender)}
                        </span>
                      </div>
                      <StatusDot
                        tone={orderStatusTone(order.status)}
                        label={ORDER_STATUS_LABELS[order.status]}
                        className="shrink-0 text-[11px]"
                      />
                    </div>

                    {/* Line 2: Service + Lab No + inline Collect / All (N) */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-[12px] text-[#57534E]">
                        <span>{order.serviceName}</span>
                        <span className="opd-mono ml-1.5 text-[11px] text-[#6B655E]">
                          {order.labNo}
                        </span>
                      </div>

                      {order.status === "pending_sample" &&
                        canStartOrder(order) && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            {canCollectAll && labPendingCount > 1 && (
                              <button
                                type="button"
                                disabled={isOffline || isBusy}
                                onClick={(e) => void handleCollectLab(e, order)}
                                className="text-[11px] font-medium text-[#1F5C58] hover:underline whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                All ({labPendingCount})
                              </button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 shrink-0 px-2 text-[11px]"
                              disabled={isOffline || isBusy}
                              onClick={(e) => void handleCollectOne(e, order)}
                            >
                              {busyOrderId === order._id
                                ? "..."
                                : order.department === "radiology" ||
                                    order.department === "procedure"
                                  ? "Start"
                                  : "Collect"}
                            </Button>
                          </div>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {canLoadMore && (
            <div className="flex justify-center border-t border-[#E8E5DF] py-3">
              <Button variant="outline" size="sm" onClick={loadMoreVisible}>
                Load more
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Live Editor / Sign-Off Pane (desktop split master-detail) */}
      <section className="hidden min-h-0 min-w-0 flex-col bg-white lg:flex">
        {selectedOrderId ? (
          <ResultEntryWorkspace
            orderId={selectedOrderId}
            embedded
            onSelectOrder={(nextId) => setSelectedOrderId(nextId)}
            hasNextOrder={Boolean(nextAfterSelected)}
            onSignedAndNext={handleSignedAndNext}
            onDirtyChange={setEditorDirty}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-10 text-center text-[14px] text-[#6B655E]">
            Select an order on the left to enter results or sign off.
          </div>
        )}
      </section>
    </div>
  );
}
