import { useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { MoreHorizontal } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  MIN_PASSWORD_LENGTH,
  ROLES,
  validateAppPassword,
  validateAppUsername,
  type AppRole,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { useIsOffline } from "../components/OfflineBanner";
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
import { AdminDailyCollectionTab } from "./AdminDailyCollectionTab";
import { AdminFacilityTab } from "./AdminFacilityTab";
import { AdminServicesTab } from "./AdminServicesTab";
import { AdminTemplatesTab } from "./AdminTemplatesTab";

const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  reception: "Reception",
  lab: "Lab",
  doctor: "Doctor",
};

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
  const me = useQuery(api.users.me);
  const isOffline = useIsOffline();

  const [activeTab, setActiveTab] = useState<
    "staff" | "services" | "templates" | "collection" | "branding" | "audit"
  >("staff");
  const [roleFilter, setRoleFilter] = useState<"all" | AppRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(
    "all"
  );
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<StaffRow | null>(null);
  const [credentialsTarget, setCredentialsTarget] = useState<StaffRow | null>(
    null
  );
  const [deactivateTarget, setDeactivateTarget] = useState<StaffRow | null>(
    null
  );

  const staffArgs = {
    role: roleFilter === "all" ? undefined : roleFilter,
    isActive: statusFilter === "all" ? undefined : statusFilter === "active",
  };

  const {
    results: staffRows,
    status: staffStatus,
    loadMore: loadMoreStaff,
  } = usePaginatedQuery(api.users.listStaff, staffArgs, {
    initialNumItems: 20,
  });

  const {
    results: auditRows,
    status: auditStatus,
    loadMore: loadMoreAudit,
  } = usePaginatedQuery(
    api.users.listAccountAuditLogs,
    activeTab === "audit" ? {} : "skip",
    { initialNumItems: 20 }
  );

  const setStaffActive = useMutation(api.users.setStaffActive);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  function showNotice(kind: "success" | "error", text: string) {
    setNotice({ kind, text, nonce: Date.now() });
  }

  async function handleToggleActive(row: StaffRow, nextActive: boolean) {
    if (isOffline) return;
    setNotice(null);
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

  return (
    <div className="space-y-6 px-6 py-5">
      <Tabs
        value={activeTab}
        onValueChange={(next) =>
          setActiveTab(
            next as
              | "staff"
              | "services"
              | "templates"
              | "collection"
              | "branding"
              | "audit"
          )
        }
        className="space-y-6"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold text-foreground">Admin</h1>
            {activeTab === "staff" && (
              <Button onClick={() => setCreateOpen(true)} disabled={isOffline}>
                Add staff
              </Button>
            )}
          </div>

          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="staff">Staff</TabsTrigger>
            <TabsTrigger value="services">Services</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="collection">Daily collection</TabsTrigger>
            <TabsTrigger value="branding">Branding</TabsTrigger>
            <TabsTrigger value="audit">Audit log</TabsTrigger>
          </TabsList>
        </div>

        {notice && (
          <Alert
            key={notice.nonce}
            variant={notice.kind === "error" ? "destructive" : "success"}
            className={notice.kind === "success" ? "opd-feedback-wash" : undefined}
          >
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        )}

        <TabsContent value="staff" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Filter by role"
              value={roleFilter}
              onValueChange={(next) => {
                if (next) setRoleFilter(next as "all" | AppRole);
              }}
            >
              <ToggleGroupItem value="all">All roles</ToggleGroupItem>
              {ROLES.map((role) => (
                <ToggleGroupItem key={role} value={role}>
                  {ROLE_LABELS[role]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Filter by status"
              value={statusFilter}
              onValueChange={(next) => {
                if (next)
                  setStatusFilter(next as "all" | "active" | "inactive");
              }}
            >
              <ToggleGroupItem value="all">All</ToggleGroupItem>
              <ToggleGroupItem value="active">Active</ToggleGroupItem>
              <ToggleGroupItem value="inactive">Inactive</ToggleGroupItem>
            </ToggleGroup>
          </div>

          <section className="border-y border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Name</TableHead>
                  <TableHead>Username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staffStatus === "LoadingFirstPage" &&
                  Array.from({ length: 4 }).map((_, index) => (
                    <TableRow key={index} className="hover:bg-transparent">
                      <TableCell colSpan={6}>
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}

                {staffStatus !== "LoadingFirstPage" &&
                  staffRows.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-muted-foreground"
                      >
                        No staff accounts match these filters.
                      </TableCell>
                    </TableRow>
                  )}

                {staffRows.map((row) => {
                  const isSelf = me?._id === row._id;
                  const busy = actionBusyId === row._id;
                  return (
                    <TableRow key={row._id}>
                      <TableCell className="font-medium text-foreground">
                        <div>
                          {row.name}
                          {isSelf && (
                            <span className="ml-1.5 font-normal text-muted-foreground">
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
                      </TableCell>
                      <TableCell className="opd-mono text-xs text-secondary-foreground">
                        {row.username}
                      </TableCell>
                      <TableCell className="text-secondary-foreground">
                        {ROLE_LABELS[row.role]}
                      </TableCell>
                      <TableCell>
                        {row.isActive ? (
                          <StatusDot tone="ok" label="Active" />
                        ) : (
                          <StatusDot tone="crit" label="Inactive" />
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatIstDateTime(row.updatedAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={busy || isOffline}
                              aria-label={`Actions for ${row.name}`}
                            >
                              <MoreHorizontal className="size-4" strokeWidth={1.6} />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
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

            {staffStatus === "CanLoadMore" && (
              <div className="flex justify-center border-t border-border py-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadMoreStaff(20)}
                >
                  Load more
                </Button>
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="services">
          <AdminServicesTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>

        <TabsContent value="templates">
          <AdminTemplatesTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>

        <TabsContent value="collection">
          <AdminDailyCollectionTab
            isOffline={isOffline}
            onNotice={showNotice}
          />
        </TabsContent>

        <TabsContent value="branding">
          <AdminFacilityTab isOffline={isOffline} onNotice={showNotice} />
        </TabsContent>

        <TabsContent value="audit">
          <section className="border-y border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>When</TableHead>
                  <TableHead>Actor</TableHead>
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
                      <TableCell
                        colSpan={4}
                        className="py-10 text-center text-muted-foreground"
                      >
                        No audit entries yet.
                      </TableCell>
                    </TableRow>
                  )}

                {auditRows.map((entry) => (
                  <TableRow key={entry._id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {formatIstDateTime(entry.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-foreground">
                      {entry.actorName}
                    </TableCell>
                    <TableCell className="text-xs text-secondary-foreground">
                      {entry.action}
                    </TableCell>
                    <TableCell className="text-secondary-foreground">
                      {entry.summary}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {auditStatus === "CanLoadMore" && (
              <div className="flex justify-center border-t border-border py-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadMoreAudit(20)}
                >
                  Load more
                </Button>
              </div>
            )}
          </section>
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

      <ResetPasswordDialog
        target={resetTarget}
        isSelf={resetTarget !== null && me?._id === resetTarget._id}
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
                  {deactivateTarget.name} ({deactivateTarget.username}) will be
                  signed out immediately and blocked from signing in until
                  reactivated.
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
                Set a new password for {target.name} ({target.username}). Active
                sessions are revoked immediately.
                {isSelf && " You will need to sign in again."}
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
      onSuccess(`Updated credentials for ${target.name}.`);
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
              ? `Printed beneath ${target.name}'s signature on signed A4 reports.`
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
              {submitting ? "Saving..." : "Save credentials"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
