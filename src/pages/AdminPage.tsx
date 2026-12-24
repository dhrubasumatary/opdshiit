import { useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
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
import { AdminDailyCollectionTab } from "./AdminDailyCollectionTab";
import { AdminServicesTab } from "./AdminServicesTab";
import { AdminTemplatesTab } from "./AdminTemplatesTab";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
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
import { formatIstDateTime } from "../lib/format";
import { cn } from "../lib/utils";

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
    "staff" | "services" | "templates" | "collection" | "audit"
  >("staff");
  const [roleFilter, setRoleFilter] = useState<"all" | AppRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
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
  const [deactivateTarget, setDeactivateTarget] = useState<StaffRow | null>(null);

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE2E6]">
        <div className="flex items-center gap-6">
          <h1 className="pb-3 text-[20px] leading-[28px] font-semibold text-[#111C21]">
            Admin
          </h1>
          <div className="flex items-center gap-1" role="tablist" aria-label="Admin sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "staff"}
              onClick={() => setActiveTab("staff")}
              className={cn(
                "border-b-2 px-2.5 pb-3 pt-1 text-[14px] font-medium transition-colors duration-[120ms] cursor-pointer",
                activeTab === "staff"
                  ? "border-[#0B5D6B] text-[#111C21]"
                  : "border-transparent text-[#43535B] hover:text-[#111C21]"
              )}
            >
              Staff
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "services"}
              onClick={() => setActiveTab("services")}
              className={cn(
                "border-b-2 px-2.5 pb-3 pt-1 text-[14px] font-medium transition-colors duration-[120ms] cursor-pointer",
                activeTab === "services"
                  ? "border-[#0B5D6B] text-[#111C21]"
                  : "border-transparent text-[#43535B] hover:text-[#111C21]"
              )}
            >
              Services
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "templates"}
              onClick={() => setActiveTab("templates")}
              className={cn(
                "border-b-2 px-2.5 pb-3 pt-1 text-[14px] font-medium transition-colors duration-[120ms] cursor-pointer",
                activeTab === "templates"
                  ? "border-[#0B5D6B] text-[#111C21]"
                  : "border-transparent text-[#43535B] hover:text-[#111C21]"
              )}
            >
              Templates
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "collection"}
              onClick={() => setActiveTab("collection")}
              className={cn(
                "border-b-2 px-2.5 pb-3 pt-1 text-[14px] font-medium whitespace-nowrap transition-colors duration-[120ms] cursor-pointer",
                activeTab === "collection"
                  ? "border-[#0B5D6B] text-[#111C21]"
                  : "border-transparent text-[#43535B] hover:text-[#111C21]"
              )}
            >
              Daily collection
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "audit"}
              onClick={() => setActiveTab("audit")}
              className={cn(
                "border-b-2 px-2.5 pb-3 pt-1 text-[14px] font-medium transition-colors duration-[120ms] cursor-pointer",
                activeTab === "audit"
                  ? "border-[#0B5D6B] text-[#111C21]"
                  : "border-transparent text-[#43535B] hover:text-[#111C21]"
              )}
            >
              Audit log
            </button>
          </div>
        </div>

        {activeTab === "staff" && (
          <div className="pb-2.5">
            <Button onClick={() => setCreateOpen(true)} disabled={isOffline}>
              Add staff
            </Button>
          </div>
        )}
      </div>

      {notice && (
        <div
          key={notice.nonce}
          role={notice.kind === "error" ? "alert" : "status"}
          className={cn(
            "rounded-[6px] border px-4 py-2.5 text-[14px]",
            notice.kind === "error"
              ? "border-[#F3C4C0] bg-[#FDF2F2] text-[#B42318]"
              : "opd-feedback-wash border-[#DCE2E6] bg-white text-[#111C21]"
          )}
        >
          {notice.text}
        </div>
      )}

      {activeTab === "staff" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={roleFilter}
              onValueChange={(value) => setRoleFilter(value as "all" | AppRole)}
            >
              <SelectTrigger className="w-[150px]" aria-label="Filter by role">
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
              <SelectTrigger className="w-[150px]" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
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
                        <div className="opd-skel h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}

                {staffStatus !== "LoadingFirstPage" && staffRows.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={6} className="py-8 text-center text-[#64747C]">
                      No staff accounts match these filters.
                    </TableCell>
                  </TableRow>
                )}

                {staffRows.map((row) => {
                  const isSelf = me?._id === row._id;
                  const busy = actionBusyId === row._id;
                  return (
                    <TableRow key={row._id}>
                      <TableCell className="font-medium text-[#111C21]">
                        <div>
                          {row.name}
                          {isSelf && (
                            <span className="ml-1.5 font-normal text-[#64747C]">
                              (you)
                            </span>
                          )}
                        </div>
                        {row.role === "doctor" &&
                          (row.qualification || row.registrationNo) && (
                            <div className="tabular-nums text-[12px] font-normal text-[#64747C]">
                              {[row.qualification, row.registrationNo]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                      </TableCell>
                      <TableCell className="text-[#43535B]">{row.username}</TableCell>
                      <TableCell className="text-[#43535B]">
                        {ROLE_LABELS[row.role]}
                      </TableCell>
                      <TableCell>
                        {row.isActive ? (
                          <span className="opd-status-fade text-[#111C21]">Active</span>
                        ) : (
                          <Badge variant="destructive" className="opd-status-fade">
                            Inactive
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums text-[#64747C] whitespace-nowrap">
                        {formatIstDateTime(row.updatedAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-4 whitespace-nowrap">
                          {row.role === "doctor" && (
                            <Button
                              variant="link"
                              disabled={busy || isOffline}
                              onClick={() => setCredentialsTarget(row)}
                            >
                              Credentials
                            </Button>
                          )}
                          <Button
                            variant="link"
                            disabled={busy || isOffline}
                            onClick={() => setResetTarget(row)}
                          >
                            Reset password
                          </Button>
                          {row.isActive ? (
                            <Button
                              variant="link"
                              disabled={busy || isSelf || isOffline}
                              title={
                                isSelf
                                  ? "You cannot deactivate your own active account."
                                  : undefined
                              }
                              onClick={() => setDeactivateTarget(row)}
                            >
                              Deactivate
                            </Button>
                          ) : (
                            <Button
                              variant="link"
                              disabled={busy || isOffline}
                              onClick={() => handleToggleActive(row, true)}
                            >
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
              <div className="flex justify-center border-t border-[#DCE2E6] py-3">
                <Button variant="outline" size="sm" onClick={() => loadMoreStaff(20)}>
                  Load more
                </Button>
              </div>
            )}
          </section>
        </div>
      ) : activeTab === "services" ? (
        <AdminServicesTab isOffline={isOffline} onNotice={showNotice} />
      ) : activeTab === "templates" ? (
        <AdminTemplatesTab isOffline={isOffline} onNotice={showNotice} />
      ) : activeTab === "collection" ? (
        <AdminDailyCollectionTab isOffline={isOffline} onNotice={showNotice} />
      ) : (
        <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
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
                      <div className="opd-skel h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}

              {auditStatus !== "LoadingFirstPage" && auditRows.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4} className="py-8 text-center text-[#64747C]">
                    No account audit entries yet.
                  </TableCell>
                </TableRow>
              )}

              {auditRows.map((entry) => (
                <TableRow key={entry._id}>
                  <TableCell className="tabular-nums text-[#64747C] whitespace-nowrap">
                    {formatIstDateTime(entry.createdAt)}
                  </TableCell>
                  <TableCell className="text-[#111C21]">{entry.actorName}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{entry.action}</Badge>
                  </TableCell>
                  <TableCell className="text-[#43535B]">{entry.summary}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {auditStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-[#DCE2E6] py-3">
              <Button variant="outline" size="sm" onClick={() => loadMoreAudit(20)}>
                Load more
              </Button>
            </div>
          )}
        </section>
      )}

      <CreateStaffDialog
        open={createOpen}
        isOffline={isOffline}
        onOpenChange={setCreateOpen}
        onSuccess={(username) => showNotice("success", `Created staff account "${username}".`)}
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
                  {deactivateTarget.name} ({deactivateTarget.username}) will be signed out immediately and blocked from signing in until reactivated.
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
              disabled={
                isOffline ||
                deactivateTarget === null ||
                actionBusyId === deactivateTarget._id
              }
              onClick={() => {
                if (deactivateTarget) {
                  void handleToggleActive(deactivateTarget, false);
                }
              }}
            >
              Deactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
            Create an account with one role and an initial password (minimum {MIN_PASSWORD_LENGTH} characters).
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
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
            <Label htmlFor="staff-role">Role</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as AppRole)}
              disabled={submitting || isOffline}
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
            <div
              role="alert"
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] leading-5 text-[#B42318]"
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
                Set a new password for {target.name} ({target.username}). Active sessions are revoked immediately.
                {isSelf && " You will need to sign in again."}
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
              autoComplete="new-password"
              disabled={submitting || isOffline}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] leading-5 text-[#B42318]"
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

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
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
            <div
              role="alert"
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] leading-5 text-[#B42318]"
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
            <Button type="submit" disabled={submitting || isOffline}>
              {submitting ? "Saving..." : "Save credentials"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
