import { useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { KeyRound, Plus, ShieldCheck, UserCheck, UserX } from "lucide-react";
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
import { formatIstDateTime } from "../lib/format";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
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
  createdAt: number;
  updatedAt: number;
};

export function AdminPage() {
  const me = useQuery(api.users.me);
  const [activeTab, setActiveTab] = useState<"staff" | "audit">("staff");
  const [roleFilter, setRoleFilter] = useState<"all" | AppRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<StaffRow | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<StaffRow | null>(null);

  const staffArgs = {
    role: roleFilter === "all" ? undefined : roleFilter,
    isActive:
      statusFilter === "all" ? undefined : statusFilter === "active",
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

  async function handleToggleActive(row: StaffRow, nextActive: boolean) {
    setNotice(null);
    setActionBusyId(row._id);
    try {
      const res = await setStaffActive({ userId: row._id, isActive: nextActive });
      setNotice({
        kind: "success",
        text: nextActive
          ? `Reactivated "${row.username}".`
          : `Deactivated "${row.username}" (${res.revokedSessions} active session${res.revokedSessions === 1 ? "" : "s"} revoked).`,
      });
      setDeactivateTarget(null);
    } catch (error) {
      setNotice({
        kind: "error",
        text: extractErrorMessage(error, "Could not update account status."),
      });
    } finally {
      setActionBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="text-sm text-muted-foreground">
            Manage staff accounts, roles, and access. Services and daily collection arrive in Steps 3 and 6.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={activeTab === "staff" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("staff")}
          >
            Staff
          </Button>
          <Button
            variant={activeTab === "audit" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("audit")}
          >
            Audit log
          </Button>
          <Button variant="outline" size="sm" disabled>
            Services (Step 3)
          </Button>
          <Button variant="outline" size="sm" disabled>
            Daily collection (Step 6)
          </Button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={
            notice.kind === "error"
              ? "rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {notice.text}
        </div>
      )}

      {activeTab === "staff" ? (
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Staff accounts</CardTitle>
              <CardDescription>
                One role per user. Deactivating an account immediately revokes active sessions.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={roleFilter}
                onValueChange={(value) => setRoleFilter(value as "all" | AppRole)}
              >
                <SelectTrigger className="w-[140px]" aria-label="Filter by role">
                  <SelectValue placeholder="All roles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  {ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  setStatusFilter(value as "all" | "active" | "inactive")
                }
              >
                <SelectTrigger className="w-[140px]" aria-label="Filter by status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>

              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                Add staff
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Updated (IST)</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staffStatus === "LoadingFirstPage" && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      Loading staff accounts...
                    </TableCell>
                  </TableRow>
                )}
                {staffStatus !== "LoadingFirstPage" && staffRows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      No staff accounts match the selected filters.
                    </TableCell>
                  </TableRow>
                )}
                {staffRows.map((row) => {
                  const isSelf = me?._id === row._id;
                  const busy = actionBusyId === row._id;
                  return (
                    <TableRow key={row._id}>
                      <TableCell className="font-medium">
                        {row.name}
                        {isSelf && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            (you)
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {row.username}
                      </TableCell>
                      <TableCell>
                        <Badge variant={row.role === "doctor" ? "default" : "outline"}>
                          {ROLE_LABELS[row.role]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={row.isActive ? "success" : "destructive"}>
                          {row.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {formatIstDateTime(row.updatedAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => setResetTarget(row)}
                          >
                            <KeyRound className="size-3.5" />
                            Reset password
                          </Button>
                          {row.isActive ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy || isSelf}
                              title={
                                isSelf
                                  ? "You cannot deactivate your own active account."
                                  : undefined
                              }
                              onClick={() => setDeactivateTarget(row)}
                            >
                              <UserX className="size-3.5" />
                              Deactivate
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleToggleActive(row, true)}
                            >
                              <UserCheck className="size-3.5" />
                              Reactivate
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {staffStatus === "CanLoadMore" && (
              <div className="flex justify-center border-t p-3">
                <Button variant="outline" size="sm" onClick={() => loadMoreStaff(20)}>
                  Load more
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-muted-foreground" />
              Account change audit log
            </CardTitle>
            <CardDescription>
              Logs staff creation, deactivation, reactivation, and password resets. Login/logout events are not logged in Step 1.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When (IST)</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Summary</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditStatus === "LoadingFirstPage" && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                      Loading audit logs...
                    </TableCell>
                  </TableRow>
                )}
                {auditStatus !== "LoadingFirstPage" && auditRows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                      No account audit records yet.
                    </TableCell>
                  </TableRow>
                )}
                {auditRows.map((entry) => (
                  <TableRow key={entry._id}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatIstDateTime(entry.createdAt)}
                    </TableCell>
                    <TableCell className="text-sm">{entry.actorName}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="font-mono text-[11px]">
                        {entry.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">{entry.summary}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {auditStatus === "CanLoadMore" && (
              <div className="flex justify-center border-t p-3">
                <Button variant="outline" size="sm" onClick={() => loadMoreAudit(20)}>
                  Load more
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <CreateStaffDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSuccess={(username) => {
          setNotice({ kind: "success", text: `Created staff account "${username}".` });
        }}
      />

      <ResetPasswordDialog
        target={resetTarget}
        isSelf={resetTarget !== null && me?._id === resetTarget._id}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
        onSuccess={(message) => setNotice({ kind: "success", text: message })}
      />

      <Dialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deactivate staff account?</DialogTitle>
            <DialogDescription>
              {deactivateTarget && (
                <>
                  <strong>{deactivateTarget.name}</strong> ({deactivateTarget.username})
                  will be signed out immediately and blocked from signing in until reactivated.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeactivateTarget(null)}
              disabled={deactivateTarget !== null && actionBusyId === deactivateTarget._id}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deactivateTarget === null || actionBusyId === deactivateTarget._id}
              onClick={() => {
                if (deactivateTarget) {
                  void handleToggleActive(deactivateTarget, false);
                }
              }}
            >
              Deactivate account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateStaffDialog({
  open,
  onOpenChange,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (username: string) => void;
}) {
  const createStaff = useMutation(api.users.createStaff);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<AppRole>("reception");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function resetForm() {
    setName("");
    setUsername("");
    setRole("reception");
    setPassword("");
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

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
          <DialogTitle>Add staff account</DialogTitle>
          <DialogDescription>
            Assign one role. Share the temporary password with the staff member securely.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="staff-name">Full name</Label>
            <Input
              id="staff-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dr. Meera Nair"
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-username">Username</Label>
            <Input
              id="staff-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. meera.nair"
              autoComplete="off"
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-role">Role</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as AppRole)}
              disabled={submitting}
            >
              <SelectTrigger id="staff-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {ROLE_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-password">Initial password</Label>
            <Input
              id="staff-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
              autoComplete="new-password"
              disabled={submitting}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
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
  onOpenChange,
  onSuccess,
}: {
  target: StaffRow | null;
  isSelf: boolean;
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
                Set a new password for <strong>{target.name}</strong> ({target.username}).
                All active sessions for this user will be revoked immediately.
                {isSelf && " Because this is your own account, you will need to sign in again."}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="reset-new-password">New password</Label>
            <Input
              id="reset-new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
              autoComplete="new-password"
              disabled={submitting}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Resetting..." : "Reset password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
