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
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useIsOffline } from "../components/OfflineBanner";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { StatusDot } from "../components/ui/status-dot";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import { getIstBusinessDate } from "../lib/format";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { orderStatusTone, ResultEntryWorkspace } from "./ResultEntryPage";

type BucketKey = "now" | "waiting" | "done";

function getYesterdayIst(todayIst: string): string {
  const base = Date.parse(`${todayIst}T00:00:00+05:30`);
  return getIstBusinessDate(base - 24 * 60 * 60 * 1000);
}

function formatBucketCount(count: number, capped?: boolean): string {
  return capped ? `${count}+` : String(count);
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
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyLabNo, setBusyLabNo] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!me || bucketInitialized) return;
    setBucket(me.role === "lab" ? "waiting" : "now");
    setBucketInitialized(true);
  }, [me, bucketInitialized]);

  const trimmedSearch = searchTerm.trim();
  const isSearching = trimmedSearch.length >= 2;
  const deptArg = departmentFilter === "all" ? undefined : departmentFilter;

  const bucketCounts = useQuery(
    api.orders.getWorklistCounts,
    bucketInitialized ? { businessDate, department: deptArg } : "skip"
  );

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

  const canLoadMore =
    !isSearching &&
    ((bucket === "waiting" && waitingQuery.status === "CanLoadMore") ||
      (bucket === "now" &&
        (collectedQuery.status === "CanLoadMore" ||
          draftQuery.status === "CanLoadMore")) ||
      (bucket === "done" &&
        (signedQuery.status === "CanLoadMore" ||
          cancelledQuery.status === "CanLoadMore")));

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

  const runWithDiscardGuard = useCallback(
    (action: () => void) => {
      if (!editorDirty) {
        action();
        return;
      }
      setPendingAction(() => action);
    },
    [editorDirty]
  );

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
      if (loading) return;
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
    runWithDiscardGuard,
  });
  queueNavRef.current = { visibleOrders, selectedOrderId, runWithDiscardGuard };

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
        runWithDiscardGuard: guard,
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
      guard(() => setSelectedOrderId(targetOrder._id));
    }

    window.addEventListener("keydown", handleKey);
    window.addEventListener("opd:focus-search", focusSearch);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("opd:focus-search", focusSearch);
    };
  }, []);

  async function executeCollectOne(order: Doc<"orders">) {
    if (isOffline) return;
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

  async function executeCollectLab(order: Doc<"orders">) {
    if (isOffline) return;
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
    runWithDiscardGuard(() => {
      setSelectedOrderId(orderId);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        navigate(`/result-entry?orderId=${orderId}`);
      }
    });
  }

  const datePresetValue =
    businessDate === todayIst
      ? "today"
      : businessDate === yesterdayIst
        ? "yesterday"
        : "";

  return (
    <div className="grid grid-cols-1 lg:h-full lg:min-h-0 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="flex flex-col border-b border-border bg-background lg:min-h-0 lg:border-r lg:border-b-0">
        <div className="space-y-3 border-b border-border px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-semibold text-foreground">Worklist</h1>
            <Select
              value={departmentFilter}
              disabled={isSearching}
              onValueChange={(value) => {
                runWithDiscardGuard(() =>
                  setDepartmentFilter(value as "all" | ServiceDepartmentValue)
                );
              }}
            >
              <SelectTrigger
                className="h-8 w-36 bg-card text-xs"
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

          <ToggleGroup
            type="single"
            size="sm"
            aria-label="Worklist bucket"
            value={bucket}
            onValueChange={(val) => {
              if (!val) return;
              const next = val as BucketKey;
              if (next === bucket && !isSearching) return;
              runWithDiscardGuard(() => {
                setBucket(next);
                setSearchTerm("");
              });
            }}
            className="w-full"
          >
            <ToggleGroupItem value="now" className="flex-1 tabular-nums">
              <span>Now</span>
              {bucketCounts && (
                <span className="text-xs text-muted-foreground">
                  {formatBucketCount(bucketCounts.now, bucketCounts.nowCapped)}
                </span>
              )}
            </ToggleGroupItem>
            <ToggleGroupItem value="waiting" className="flex-1 tabular-nums">
              <span>Waiting</span>
              {bucketCounts && (
                <span className="text-xs text-muted-foreground">
                  {formatBucketCount(
                    bucketCounts.waiting,
                    bucketCounts.waitingCapped
                  )}
                </span>
              )}
            </ToggleGroupItem>
            <ToggleGroupItem value="done" className="flex-1 tabular-nums">
              <span>Done</span>
              {bucketCounts && (
                <span className="text-xs text-muted-foreground">
                  {formatBucketCount(bucketCounts.done, bucketCounts.doneCapped)}
                </span>
              )}
            </ToggleGroupItem>
          </ToggleGroup>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.6}
            />
            <Input
              ref={searchInputRef}
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Lab No, UHID, name, or test"
              aria-label="Search orders by Lab No, UHID, name, or test"
              className="h-8 bg-card pl-8 text-sm"
            />
          </div>

          <div className="flex items-center gap-2">
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Date preset"
              value={datePresetValue}
              disabled={isSearching}
              onValueChange={(next) => {
                if (!next) return;
                const target = next === "today" ? todayIst : yesterdayIst;
                if (target === businessDate) return;
                runWithDiscardGuard(() => setBusinessDate(target));
              }}
            >
              <ToggleGroupItem value="today">Today</ToggleGroupItem>
              <ToggleGroupItem value="yesterday">Yesterday</ToggleGroupItem>
            </ToggleGroup>
            <Input
              type="date"
              value={businessDate}
              disabled={isSearching}
              onChange={(e) => {
                if (!e.target.value || e.target.value === businessDate) return;
                const next = e.target.value;
                runWithDiscardGuard(() => setBusinessDate(next));
              }}
              aria-label="Business date (IST)"
              className="ml-auto h-8 w-36 bg-card px-2 text-xs tabular-nums"
            />
          </div>
        </div>

        {notice && (
          <div className="border-b border-border px-4 py-2">
            <Alert
              key={notice.nonce}
              variant={notice.kind === "error" ? "destructive" : "success"}
              className="py-1.5 text-xs"
            >
              <AlertDescription className="text-xs">
                {notice.text}
              </AlertDescription>
            </Alert>
          </div>
        )}

        {/* Queue list scrolls independently on desktop; flows naturally on mobile */}
        <div className="bg-card lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {loading ? (
            <div className="space-y-2.5 p-4" aria-busy="true">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">
              {isSearching
                ? `No orders matching "${trimmedSearch}".`
                : bucket === "now"
                  ? "No collected or draft orders right now."
                  : bucket === "waiting"
                    ? "No orders waiting for sample collection."
                    : "No completed or cancelled orders for this date."}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {visibleOrders.map((order) => {
                const active = order._id === selectedOrderId;
                const labPendingCount = pendingCountByLab.get(order.labNo) ?? 0;
                const isBusy =
                  busyOrderId === order._id || busyLabNo === order.labNo;
                const showCollect =
                  order.status === "pending_sample" && canStartOrder(order);

                return (
                  <li
                    key={order._id}
                    className={cn(
                      "relative flex flex-col gap-1 px-4 py-3 transition-colors duration-150",
                      active
                        ? "border-l-2 border-l-primary bg-accent"
                        : "hover:bg-hover"
                    )}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => handleRowSelect(order._id)}
                      className="flex h-auto w-full flex-col items-stretch gap-1 rounded-sm p-0 text-left font-normal hover:bg-transparent"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-medium text-foreground">
                          {order.patientSnapshot.fullName}
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground tabular-nums">
                            {order.patientSnapshot.ageLabel} ·{" "}
                            {formatGenderShort(order.patientSnapshot.gender)}
                          </span>
                        </span>
                        <StatusDot
                          tone={orderStatusTone(order.status)}
                          label={ORDER_STATUS_LABELS[order.status]}
                          className="shrink-0"
                        />
                      </span>

                      <span className="truncate text-xs text-secondary-foreground">
                        {order.serviceName}
                        <span className="opd-mono ml-1.5 text-muted-foreground">
                          {order.labNo}
                        </span>
                      </span>
                    </Button>

                    {showCollect && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        {canCollectAll && labPendingCount > 1 && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            disabled={isOffline || isBusy}
                            onClick={() => {
                              if (order._id !== selectedOrderId) {
                                runWithDiscardGuard(
                                  () => void executeCollectLab(order)
                                );
                              } else {
                                void executeCollectLab(order);
                              }
                            }}
                          >
                            All ({labPendingCount})
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isOffline || isBusy}
                          onClick={() => {
                            if (order._id !== selectedOrderId) {
                              runWithDiscardGuard(
                                () => void executeCollectOne(order)
                              );
                            } else {
                              void executeCollectOne(order);
                            }
                          }}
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
                  </li>
                );
              })}
            </ul>
          )}

          {canLoadMore && (
            <div className="flex justify-center border-t border-border py-3">
              <Button variant="outline" size="sm" onClick={loadMoreVisible}>
                Load more
              </Button>
            </div>
          )}
        </div>
      </aside>

      <section className="hidden min-h-0 min-w-0 flex-col bg-card lg:flex">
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
          <div className="flex flex-1 items-center justify-center p-10 text-center text-sm text-muted-foreground">
            Select an order on the left to enter results or sign off.
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingAction !== null}
        title="Discard unsaved changes?"
        description="You have unsaved report edits. Switching away will discard them."
        confirmLabel="Discard"
        cancelLabel="Stay"
        destructive
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          const run = pendingAction;
          setPendingAction(null);
          setEditorDirty(false);
          run?.();
        }}
      />
    </div>
  );
}
