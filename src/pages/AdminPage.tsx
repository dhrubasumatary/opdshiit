import { useEffect, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { CheckCircle2, Circle, History, Loader2, MoreHorizontal, Search, Users } from "lucide-react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  MIN_PASSWORD_LENGTH,
  ROLES,
  stripRoleSuffix,
  validateAppPassword,
  validateAppUsername,
  type AppRole,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { EmptyState } from "../components/EmptyState";
import { useIsOffline } from "../components/OfflineBanner";
import { PageHeader } from "../components/PageHeader";
import { Alert, AlertDescription } from "../components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { Avatar } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button, buttonVariants } from "../components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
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
import { formatIstDateTime } from "../lib/format";
import { useSession } from "../lib/session";
import { AdminDailyCollectionTab } from "./AdminDailyCollectionTab";
import { AdminFacilityTab } from "./AdminFacilityTab";
import { AdminPaymentsTab } from "./AdminPaymentsTab";
import { AdminServicesTab } from "./AdminServicesTab";
import { AdminTemplatesTab } from "./AdminTemplatesTab";

const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  reception: "Reception",
  lab: "Lab",
  doctor: "Doctor",
};

function formatAuditAction(action: string): string {
  return action.replace(/[._]/g, " ");
}

type AdminTabKey =
  | "staff"
  | "services"
  | "templates"
  | "collection"
  | "payments"
  | "branding"
  | "audit";

const VALID_TABS = new Set<AdminTabKey>([
  "staff",
  "services",
  "templates",
  "collection",
  "payments",
  "branding",
  "audit",
]);

type StaffRow = {
  _id: Id<"users">;
  name: string;
  username: string;
  role: AppRole;
  isActive: boolean;
  qualification?: string;
  registrationNo?: string;
  createdAt: number;
  updatedAt: number;
};

export function AdminPage() {
  const { user: me, canQuery } = useSession();
  const isOffline = useIsOffline();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<AdminTabKey>("staff");
  const [roleFilter, setRoleFilter] = useState<"all" | AppRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(
    "all"
  );
  const [auditSearch, setAuditSearch] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editNameTarget, setEditNameTarget] = useState<StaffRow | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffRow | null>(null);
  const [credentialsTarget, setCredentialsTarget] = useState<StaffRow | null>(
    null
  );
  const [deactivateTarget, setDeactivateTarget] = useState<StaffRow | null>(
    null
  );

  useEffect(() => {
    const tabParam = searchParams.get("tab") as AdminTabKey | null;
    if (tabParam && VALID_TABS.has(tabParam)) {
      setActiveTab(tabParam);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const staffArgs = {
    role: roleFilter === "all" ? undefined : roleFilter,
    isActive: statusFilter === "all" ? undefined : statusFilter === "active",
  };

  const {
    results: staffRows,
    status: staffStatus,
    loadMore: loadMoreStaff,
  } = usePaginatedQuery(api.users.listStaff, canQuery ? staffArgs : "skip", {
    initialNumItems: 20,
  });

  const trimmedAuditSearch = auditSearch.trim();
  const {
    results: auditRows,
    status: auditStatus,
    loadMore: loadMoreAudit,
  } = usePaginatedQuery(
    api.users.listAccountAuditLogs,
    canQuery && activeTab === "audit"
      ? trimmedAuditSearch
        ? { search: trimmedAuditSearch }
        : {}
      : "skip",
    { initialNumItems: 20 }
  );

  const setStaffActive = useMutation(api.users.setStaffActive);
  const setupStatus = useQuery(api.users.getSetupStatus, canQuery ? {} : "skip");
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  function showNotice(kind: "success" | "error", text: string) {
    if (kind === "error") toast.error(text);
    else toast.success(text);
  }

  async function handleToggleActive(row: StaffRow, nextActive: boolean) {
    if (isOffline) return;
    setActionBusyId(row._id);
    try {
      const res = await setStaffActive({ userId: row._id, isActive: nextActive });
      showNotice(
        "success",
        nextActive
          ? `Reactivated "${row.username}".`
          : `Deactivated "${row.username}" (${res.revokedSessions} active session${res.revokedSessions === 1 ? "" : "s"} revoked).`
      );
      setDeactivateTarget(null);
    } catch (error) {
      showNotice(
        "error",
        extractErrorMessage(error, "Could not update account status.")
      );
    } finally {
      setActionBusyId(null);
    }
  }

  const setupSteps = setupStatus
    ? [
        {
          key: "staff",
          label: "Staff accounts",
          done: setupStatus.hasMultipleStaff,
          onSelect: () => {
            setActiveTab("staff");
            setCreateOpen(true);
          },
        },
        {
          key: "doctor",
          label: "Doctor credentials",
          done: setupStatus.hasDoctorWithCreds,
          onSelect: () => {
            setActiveTab("staff");
            const missingDoc = staffRows.find(
              (r) => r._id === setupStatus.firstDoctorMissingCredsId
            );
            if (missingDoc) {
              setCredentialsTarget(missingDoc);
            } else {
              setRoleFilter("doctor");
              setStatusFilter("active");
            }
          },
        },
        {
          key: "services",
          label: "Services",
          done: setupStatus.hasActiveService,
          onSelect: () => setActiveTab("services"),
        },
        {
          key: "branding",
          label: "Clinic branding",
          done: setupStatus.hasConfiguredFacility,
          onSelect: () => setActiveTab("branding"),
        },
      ]
    : [];
  const incompleteSteps = setupSteps.filter((s) => !s.done);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-3 lg:h-full lg:min-h-0">
      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as AdminTabKey)}
        className="flex flex-1 flex-col gap-3 lg:min-h-0"
      >
        <div className="shrink-0 space-y-2.5">
          <PageHeader
            title="Admin"
            actions={
              <div className="flex items-center gap-2">
                {incompleteSteps.length > 0 && (
                  <Popover open={setupOpen} onOpenChange={setSetupOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="warning" size="sm" className="tabular-nums">
                        Setup: {incompleteSteps.length} left
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-60 p-1.5">
                      <div className="space-y-0.5">
                        {setupSteps.map((step) => (
                          <Button
                            key={step.key}
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSetupOpen(false);
                              step.onSelect();
                            }}
                            className="w-full justify-start gap-2 px-2 font-normal"
                          >
                            {step.done ? (
                              <CheckCircle2 className="size-3.5 text-success" />
                            ) : (
                              <Circle className="size-3.5 text-warning" />
                            )}
                            <span
                              className={
                                step.done
                                  ? "text-muted-foreground line-through"
                                  : "text-foreground"
                              }
                            >
                              {step.label}
                            </span>
                          </Button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>
                )}
                {activeTab === "staff" && (
                  <Button
                    onClick={() => setCreateOpen(true)}
                    disabled={isOffline}
                  >
                    Add staff
                  </Button>
                )}
              </div>
            }
          />

          <TabsList className="w-full justify-start">
            <TabsTrigger value="staff" data-tour="admin-tab-staff">
              Staff
            </TabsTrigger>
            <TabsTrigger value="services" data-tour="admin-tab-services">
              Services
            </TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="collection" data-tour="admin-tab-collection">
              Daily collection
            </TabsTrigger>
            <TabsTrigger value="payments" data-tour="admin-tab-payments">
              Payments
            </TabsTrigger>
            <TabsTrigger value="branding">Branding</TabsTrigger>
            <TabsTrigger value="audit">Audit log</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="staff" className="mt-0 flex min-h-0 flex-1 flex-col gap-3 data-[state=inactive]:hidden">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <div className="opd-no-scrollbar max-w-full overflow-x-auto">
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Filter by role"
                value={roleFilter}
                onValueChange={(next) => {
                  if (next) setRoleFilter(next as "all" | AppRole);
                }}
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                {ROLES.map((role) => (
                  <ToggleGroupItem key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <Select
              value={statusFilter}
              onValueChange={(next) =>
                setStatusFilter(next as "all" | "active" | "inactive")
              }
            >
              <SelectTrigger className="w-32 text-xs" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <section className="opd-inset-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
            <Table containerClassName="flex-1 min-h-0 overflow-auto opd-scroll-quiet">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="border-b border-glass-divider hover:bg-transparent">
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden lg:table-cell">Updated</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staffStatus === "LoadingFirstPage" &&
                  Array.from({ length: 4 }).map((_, index) => (
                    <TableRow key={index} className="hover:bg-transparent">
                      <TableCell colSpan={6}>
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}

                {staffStatus !== "LoadingFirstPage" &&
                  staffRows.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={6} className="p-0">
                        <EmptyState
                          icon={Users}
                          title="No staff accounts match"
                          description="Adjust the role or status filter, or create a new account."
                        />
                      </TableCell>
                    </TableRow>
                  )}

                {staffRows.map((row) => {
                  const isSelf = me._id === row._id;
                  const busy = actionBusyId === row._id;
                  const cleanName = stripRoleSuffix(row.name);
                  return (
                    <TableRow key={row._id}>
                      <TableCell className="font-medium text-foreground">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={cleanName} fallback="ST" />
                          <div>
                            <div>
                              {cleanName}
                              {isSelf && (
                                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                  (you)
                                </span>
                              )}
                            </div>
                            {row.role === "doctor" &&
                              (row.qualification || row.registrationNo) && (
                                <div className="text-xs font-normal text-muted-foreground">
                                  {[row.qualification, row.registrationNo]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="opd-mono hidden text-xs text-secondary-foreground md:table-cell">
                        {row.username}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {ROLE_LABELS[row.role]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {row.isActive ? (
                          <span className="text-xs text-muted-foreground">Active</span>
                        ) : (
                          <StatusDot tone="crit" label="Inactive" />
                        )}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground tabular-nums lg:table-cell">
                        {formatIstDateTime(row.updatedAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={busy || isOffline}
                              aria-label={`Actions for ${cleanName}`}
                            >
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => setEditNameTarget(row)}
                            >
                              Edit name
                            </DropdownMenuItem>
                            {row.role === "doctor" && (
                              <DropdownMenuItem
                                onSelect={() => setCredentialsTarget(row)}
                              >
                                Edit credentials
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onSelect={() => setResetTarget(row)}
                            >
                              Reset password
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {row.isActive ? (
                              <DropdownMenuItem
                                variant="destructive"
                                disabled={isSelf}
                                onSelect={() => setDeactivateTarget(row)}
                              >
                                Deactivate
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onSelect={() =>
                                  void handleToggleActive(row, true)
                                }
                              >
                                Reactivate
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <div className="flex h-10 shrink-0 items-center justify-between border-t border-glass-divider px-4 text-xs text-muted-foreground tabular-nums">
              <span>Showing {staffRows.length} staff</span>
              {staffStatus === "CanLoadMore" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => loadMoreStaff(20)}
                >
                  Load more
                </Button>
              )}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="services" className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto opd-scroll-quiet data-[state=inactive]:hidden">
          <AdminServicesTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>

        <TabsContent value="templates" className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto opd-scroll-quiet data-[state=inactive]:hidden">
          <AdminTemplatesTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>

        <TabsContent value="collection" className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto opd-scroll-quiet data-[state=inactive]:hidden">
          <AdminDailyCollectionTab
            isOffline={isOffline}
            onNotice={showNotice}
          />
        </TabsContent>

        <TabsContent value="branding" className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto opd-scroll-quiet data-[state=inactive]:hidden">
          <AdminFacilityTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>

        <TabsContent value="audit" className="mt-0 flex min-h-0 flex-1 flex-col gap-3 data-[state=inactive]:hidden">
          <div className="relative w-full max-w-sm shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search staff, action, bill, or UHID"
              aria-label="Filter audit logs"
              className="bg-card pl-8"
            />
          </div>

          <section className="opd-inset-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
            <Table containerClassName="flex-1 min-h-0 overflow-auto opd-scroll-quiet">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="border-b border-glass-divider hover:bg-transparent">
                  <TableHead>When</TableHead>
                  <TableHead className="hidden md:table-cell">Staff</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Summary</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditStatus === "LoadingFirstPage" &&
                  Array.from({ length: 4 }).map((_, index) => (
                    <TableRow key={index} className="hover:bg-transparent">
                      <TableCell colSpan={4}>
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}

                {auditStatus !== "LoadingFirstPage" &&
                  auditRows.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={4} className="p-0">
                        <EmptyState
                          icon={History}
                          title={
                            trimmedAuditSearch
                              ? `No match for "${trimmedAuditSearch}"`
                              : "No entries yet"
                          }
                        />
                      </TableCell>
                    </TableRow>
                  )}

                {auditRows.map((entry) => (
                  <TableRow key={entry._id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {formatIstDateTime(entry.createdAt)}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-foreground md:table-cell">
                      {stripRoleSuffix(entry.actorName)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs capitalize text-secondary-foreground">
                      {formatAuditAction(entry.action)}
                    </TableCell>
                    <TableCell className="text-secondary-foreground">
                      {entry.summary}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="flex h-10 shrink-0 items-center justify-between border-t border-glass-divider px-4 text-xs text-muted-foreground tabular-nums">
              <span>Showing {auditRows.length} entries</span>
              {auditStatus === "CanLoadMore" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => loadMoreAudit(20)}
                >
                  Load more
                </Button>
              )}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="payments" className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto opd-scroll-quiet data-[state=inactive]:hidden">
          <AdminPaymentsTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>
      </Tabs>

      <CreateStaffDialog
        open={createOpen}
        isOffline={isOffline}
        onOpenChange={setCreateOpen}
        onSuccess={(username) =>
          showNotice("success", `Created staff account "${username}".`)
        }
      />

      <EditNameDialog
        target={editNameTarget}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setEditNameTarget(null);
        }}
        onSuccess={(message) => showNotice("success", message)}
      />

      <ResetPasswordDialog
        target={resetTarget}
        isSelf={resetTarget !== null && me._id === resetTarget._id}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
        onSuccess={(message) => showNotice("success", message)}
      />

      <EditCredentialsDialog
        target={credentialsTarget}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setCredentialsTarget(null);
        }}
        onSuccess={(message) => showNotice("success", message)}
      />

      <AlertDialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate staff account?</AlertDialogTitle>
            <AlertDialogDescription>
              {deactivateTarget && (
                <>
                  {stripRoleSuffix(deactivateTarget.name)} ({deactivateTarget.username}) will be
                  signed out immediately.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={
                deactivateTarget !== null &&
                actionBusyId === deactivateTarget._id
              }
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              disabled={
                isOffline ||
                deactivateTarget === null ||
                actionBusyId === deactivateTarget._id
              }
              onClick={(e) => {
                e.preventDefault();
                if (deactivateTarget) {
                  void handleToggleActive(deactivateTarget, false);
                }
              }}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EditNameDialog({
  target,
  isOffline,
  onOpenChange,
  onSuccess,
}: {
  target: StaffRow | null;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (message: string) => void;
}) {
  const updateName = useMutation(api.users.updateStaffName);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [syncedId, setSyncedId] = useState<string | null>(null);
  if (target && target._id !== syncedId) {
    setSyncedId(target._id);
    setName(stripRoleSuffix(target.name));
    setError(null);
  } else if (!target && syncedId !== null) {
    setSyncedId(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    setError(null);
    if (isOffline) {
      setError("Offline — cannot update name until connection returns.");
      return;
    }
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await updateName({ userId: target._id, name: name.trim() });
      onOpenChange(false);
      onSuccess(`Updated display name for "${target.username}".`);
    } catch (err) {
      setError(extractErrorMessage(err, "Could not update display name."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit display name</DialogTitle>
          <DialogDescription>
            {target ? `Shown on receipts, reports, and audit logs for @${target.username}.` : ""}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-staff-name">Display name</Label>
              <Input
                id="edit-staff-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || isOffline}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? "Saving..." : "Save name"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CreateStaffDialog({
  open,
  isOffline,
  onOpenChange,
  onSuccess,
}: {
  open: boolean;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (username: string) => void;
}) {
  const createStaff = useMutation(api.users.createStaff);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<AppRole>("reception");
  const [password, setPassword] = useState("");
  const [qualification, setQualification] = useState("");
  const [registrationNo, setRegistrationNo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function resetForm() {
    setName("");
    setUsername("");
    setRole("reception");
    setPassword("");
    setQualification("");
    setRegistrationNo("");
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isOffline) {
      setError("Offline — cannot create accounts until connection returns.");
      return;
    }
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters.");
      return;
    }
    const usernameErr = validateAppUsername(username.trim().toLowerCase());
    if (usernameErr !== null) {
      setError(usernameErr);
      return;
    }
    const passwordErr = validateAppPassword(password);
    if (passwordErr !== null) {
      setError(passwordErr);
      return;
    }

    setSubmitting(true);
    try {
      const normalized = username.trim().toLowerCase();
      await createStaff({
        name: name.trim(),
        username: normalized,
        role,
        password,
        qualification:
          role === "doctor" && qualification.trim()
            ? qualification.trim()
            : undefined,
        registrationNo:
          role === "doctor" && registrationNo.trim()
            ? registrationNo.trim()
            : undefined,
      });
      resetForm();
      onOpenChange(false);
      onSuccess(normalized);
    } catch (err) {
      setError(extractErrorMessage(err, "Could not create staff account."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) resetForm();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add staff</DialogTitle>
          <DialogDescription>
            Create an account with one role and an initial password (minimum{" "}
            {MIN_PASSWORD_LENGTH} characters).
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="staff-name">Name</Label>
              <Input
                id="staff-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="staff-username">Username</Label>
              <Input
                id="staff-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="off"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Role</Label>
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Staff role"
                value={role}
                onValueChange={(next) => {
                  if (next) setRole(next as AppRole);
                }}
                disabled={submitting || isOffline}
                className="w-full"
              >
                {ROLES.map((item) => (
                  <ToggleGroupItem key={item} value={item} className="flex-1">
                    {ROLE_LABELS[item]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="staff-password">Password</Label>
              <Input
                id="staff-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                disabled={submitting || isOffline}
              />
            </div>

            {role === "doctor" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="staff-qualification">Qualification</Label>
                  <Input
                    id="staff-qualification"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder="e.g. MD Pathology"
                    disabled={submitting || isOffline}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="staff-reg-no">Registration No</Label>
                  <Input
                    id="staff-reg-no"
                    value={registrationNo}
                    onChange={(e) => setRegistrationNo(e.target.value)}
                    placeholder="e.g. AMC-2019-04821"
                    className="tabular-nums"
                    disabled={submitting || isOffline}
                  />
                </div>
              </div>
            )}

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || isOffline}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? "Creating..." : "Create account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  target,
  isSelf,
  isOffline,
  onOpenChange,
  onSuccess,
}: {
  target: StaffRow | null;
  isSelf: boolean;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (message: string) => void;
}) {
  const resetPassword = useMutation(api.users.resetStaffPassword);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    setError(null);

    if (isOffline) {
      setError("Offline — cannot reset passwords until connection returns.");
      return;
    }
    const passwordErr = validateAppPassword(newPassword);
    if (passwordErr !== null) {
      setError(passwordErr);
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPassword({
        userId: target._id,
        newPassword,
      });
      setNewPassword("");
      onOpenChange(false);
      onSuccess(
        `Reset password for "${target.username}" (${res.revokedSessions} active session${res.revokedSessions === 1 ? "" : "s"} revoked).`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Could not reset password."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(next) => {
        if (!next) {
          setNewPassword("");
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset password</DialogTitle>
          <DialogDescription>
            {target && (
              <>
                New password for {stripRoleSuffix(target.name)} ({target.username}).
                {isSelf && " You will sign in again."}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reset-new-password">New password</Label>
              <Input
                id="reset-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                disabled={submitting || isOffline}
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || isOffline}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? "Resetting..." : "Reset password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditCredentialsDialog({
  target,
  isOffline,
  onOpenChange,
  onSuccess,
}: {
  target: StaffRow | null;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (message: string) => void;
}) {
  const updateCredentials = useMutation(api.users.updateStaffCredentials);
  const [qualification, setQualification] = useState("");
  const [registrationNo, setRegistrationNo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [syncedId, setSyncedId] = useState<string | null>(null);
  if (target && target._id !== syncedId) {
    setSyncedId(target._id);
    setQualification(target.qualification ?? "");
    setRegistrationNo(target.registrationNo ?? "");
    setError(null);
  } else if (!target && syncedId !== null) {
    setSyncedId(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    setError(null);

    if (isOffline) {
      setError("Offline — cannot update credentials until connection returns.");
      return;
    }

    setSubmitting(true);
    try {
      await updateCredentials({
        userId: target._id,
        qualification: qualification.trim() || undefined,
        registrationNo: registrationNo.trim() || undefined,
      });
      onOpenChange(false);
      onSuccess(`Updated credentials for ${stripRoleSuffix(target.name)}.`);
    } catch (err) {
      setError(extractErrorMessage(err, "Could not update credentials."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit doctor credentials</DialogTitle>
          <DialogDescription>
            {target
              ? `Printed beneath ${stripRoleSuffix(target.name)}'s signature.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-qualification">Qualification</Label>
              <Input
                id="edit-qualification"
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                placeholder="e.g. MD Pathology"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-reg-no">Registration No</Label>
              <Input
                id="edit-reg-no"
                value={registrationNo}
                onChange={(e) => setRegistrationNo(e.target.value)}
                placeholder="e.g. AMC-2019-04821"
                className="tabular-nums"
                disabled={submitting || isOffline}
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || isOffline}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? "Saving..." : "Save credentials"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
