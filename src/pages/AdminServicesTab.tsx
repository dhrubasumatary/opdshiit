import { useEffect, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Loader2, MoreHorizontal, Package, Settings2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  paiseToRupeesInput,
  rupeesInputToPaise,
  SERVICE_DEPARTMENTS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { DepartmentBadge } from "../components/DepartmentBadge";
import { EmptyState } from "../components/EmptyState";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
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
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import { formatPaise } from "../lib/format";
import { useSession } from "../lib/session";

type PackageRow = Doc<"packages"> & {
  includedServices: Array<{ _id: Id<"services">; code: string; name: string }>;
};

export function AdminServicesTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const { canQuery } = useSession();
  const [subTab, setSubTab] = useState<"services" | "packages">("services");
  const [serviceDialogOpen, setServiceDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState<Doc<"services"> | null>(
    null
  );
  const [packageDialogOpen, setPackageDialogOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<PackageRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    results: services,
    status: servicesStatus,
    loadMore: loadMoreServices,
  } = usePaginatedQuery(api.services.listAll, canQuery ? {} : "skip", {
    initialNumItems: 25,
  });

  const {
    results: packages,
    status: packagesStatus,
    loadMore: loadMorePackages,
  } = usePaginatedQuery(
    api.packages.listAll,
    canQuery && subTab === "packages" ? {} : "skip",
    { initialNumItems: 25 }
  );

  const setServiceActive = useMutation(api.services.setServiceActive);
  const setPackageActive = useMutation(api.packages.setPackageActive);

  async function toggleService(row: Doc<"services">) {
    if (isOffline) return;
    setBusyId(row._id);
    try {
      await setServiceActive({ serviceId: row._id, isActive: !row.isActive });
      onNotice(
        "success",
        `${row.isActive ? "Deactivated" : "Activated"} service ${row.code}.`
      );
    } catch (err) {
      onNotice("error", extractErrorMessage(err, "Could not update service."));
    } finally {
      setBusyId(null);
    }
  }

  async function togglePackage(row: PackageRow) {
    if (isOffline) return;
    setBusyId(row._id);
    try {
      await setPackageActive({ packageId: row._id, isActive: !row.isActive });
      onNotice(
        "success",
        `${row.isActive ? "Deactivated" : "Activated"} package ${row.code}.`
      );
    } catch (err) {
      onNotice("error", extractErrorMessage(err, "Could not update package."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup
          type="single"
          aria-label="Catalog view"
          value={subTab}
          onValueChange={(next) => {
            if (next) setSubTab(next as "services" | "packages");
          }}
        >
          <ToggleGroupItem value="services">Services</ToggleGroupItem>
          <ToggleGroupItem value="packages">Packages</ToggleGroupItem>
        </ToggleGroup>

        {subTab === "services" ? (
          <Button
            disabled={isOffline}
            onClick={() => {
              setEditingService(null);
              setServiceDialogOpen(true);
            }}
          >
            Add service
          </Button>
        ) : (
          <Button
            disabled={isOffline}
            onClick={() => {
              setEditingPackage(null);
              setPackageDialogOpen(true);
            }}
          >
            Add package
          </Button>
        )}
      </div>

      {subTab === "services" ? (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="hidden sm:table-cell">Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Department</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {servicesStatus === "LoadingFirstPage" &&
                Array.from({ length: 4 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell colSpan={6}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}

              {servicesStatus !== "LoadingFirstPage" && services.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="p-0">
                    <EmptyState
                      icon={Settings2}
                      title="No services configured yet"
                      description="Add lab tests, radiology scans, or OPD consultations."
                    />
                  </TableCell>
                </TableRow>
              )}

              {services.map((svc) => (
                <TableRow key={svc._id}>
                  <TableCell className="opd-mono hidden whitespace-nowrap text-xs font-medium text-foreground sm:table-cell">
                    {svc.code}
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    <div>{svc.name}</div>
                    <div className="opd-mono text-xs font-normal text-muted-foreground sm:hidden">
                      {svc.code}
                    </div>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap md:table-cell">
                    <DepartmentBadge department={svc.department} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-foreground tabular-nums">
                    {formatPaise(svc.pricePaise)}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {svc.isActive ? (
                      <StatusDot tone="ok" label="Active" />
                    ) : (
                      <StatusDot tone="crit" label="Inactive" />
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={isOffline || busyId === svc._id}
                          aria-label={`Actions for ${svc.code}`}
                        >
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditingService(svc);
                            setServiceDialogOpen(true);
                          }}
                        >
                          Edit service
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant={svc.isActive ? "destructive" : "default"}
                          onSelect={() => void toggleService(svc)}
                        >
                          {svc.isActive ? "Deactivate" : "Activate"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {servicesStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-border py-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadMoreServices(25)}
              >
                Load more
              </Button>
            </div>
          )}
        </section>
      ) : (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Includes</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {packagesStatus === "LoadingFirstPage" &&
                Array.from({ length: 3 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell colSpan={6}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}

              {packagesStatus !== "LoadingFirstPage" && packages.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="p-0">
                    <EmptyState
                      icon={Package}
                      title="No packages configured yet"
                      description="Bundle multiple active tests under one fixed rate."
                    />
                  </TableCell>
                </TableRow>
              )}

              {packages.map((pkg) => (
                <TableRow key={pkg._id}>
                  <TableCell className="opd-mono whitespace-nowrap text-xs font-medium text-foreground">
                    {pkg.code}
                  </TableCell>
                  <TableCell className="text-foreground">{pkg.name}</TableCell>
                  <TableCell className="opd-mono hidden text-xs text-muted-foreground md:table-cell">
                    {pkg.includedServices.map((s) => s.code).join(", ")}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-foreground tabular-nums">
                    {formatPaise(pkg.pricePaise)}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {pkg.isActive ? (
                      <StatusDot tone="ok" label="Active" />
                    ) : (
                      <StatusDot tone="crit" label="Inactive" />
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={isOffline || busyId === pkg._id}
                          aria-label={`Actions for ${pkg.code}`}
                        >
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditingPackage(pkg);
                            setPackageDialogOpen(true);
                          }}
                        >
                          Edit package
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant={pkg.isActive ? "destructive" : "default"}
                          onSelect={() => void togglePackage(pkg)}
                        >
                          {pkg.isActive ? "Deactivate" : "Activate"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {packagesStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-border py-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadMorePackages(25)}
              >
                Load more
              </Button>
            </div>
          )}
        </section>
      )}

      <ServiceDialog
        open={serviceDialogOpen}
        editing={editingService}
        isOffline={isOffline}
        onOpenChange={setServiceDialogOpen}
        onSaved={(message) => onNotice("success", message)}
      />

      <PackageDialog
        open={packageDialogOpen}
        editing={editingPackage}
        isOffline={isOffline}
        onOpenChange={setPackageDialogOpen}
        onSaved={(message) => onNotice("success", message)}
      />
    </div>
  );
}

function ServiceDialog({
  open,
  editing,
  isOffline,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: Doc<"services"> | null;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (message: string) => void;
}) {
  const upsertService = useMutation(api.services.upsertService);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [alias, setAlias] = useState("");
  const [department, setDepartment] =
    useState<ServiceDepartmentValue>("hematology");
  const [rateRupees, setRateRupees] = useState("");
  const [sampleType, setSampleType] = useState("");
  const [requiresReport, setRequiresReport] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCode(editing?.code ?? "");
      setName(editing?.name ?? "");
      setAlias(editing?.alias ?? "");
      setDepartment(editing?.department ?? "hematology");
      setRateRupees(editing ? paiseToRupeesInput(editing.pricePaise) : "");
      setSampleType(editing?.sampleType ?? "");
      setRequiresReport(editing?.requiresReport ?? true);
      setError(null);
    }
  }, [open, editing]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const pricePaise = rupeesInputToPaise(rateRupees);
    if (pricePaise === null) {
      setError("Enter a valid rate (up to 2 decimal places).");
      return;
    }

    setSubmitting(true);
    try {
      await upsertService({
        serviceId: editing?._id,
        expectedVersion: editing?.version,
        code,
        name,
        alias: alias || undefined,
        department,
        pricePaise,
        sampleType: sampleType || undefined,
        requiresReport,
      });
      onOpenChange(false);
      onSaved(
        editing
          ? `Updated service ${code.trim().toUpperCase()}.`
          : `Added service ${code.trim().toUpperCase()}.`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save service."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Edit service" : "Add service"}</DialogTitle>
          <DialogDescription>
            Configure test code, department, and billing rate.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="svc-code">Code</Label>
                <Input
                  id="svc-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. CBC"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="svc-rate">Rate (₹)</Label>
                <Input
                  id="svc-rate"
                  type="text"
                  inputMode="decimal"
                  value={rateRupees}
                  onChange={(e) => setRateRupees(e.target.value)}
                  placeholder="350"
                  className="text-right tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="svc-name">Name</Label>
              <Input
                id="svc-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Complete Blood Count (CBC)"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="svc-dept">Department</Label>
                <Select
                  value={department}
                  onValueChange={(value) =>
                    setDepartment(value as ServiceDepartmentValue)
                  }
                  disabled={submitting || isOffline}
                >
                  <SelectTrigger id="svc-dept">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SERVICE_DEPARTMENTS.map((dept) => (
                      <SelectItem key={dept} value={dept}>
                        {DEPARTMENT_LABELS[dept]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="svc-sample">Sample type</Label>
                <Input
                  id="svc-sample"
                  value={sampleType}
                  onChange={(e) => setSampleType(e.target.value)}
                  placeholder="EDTA Blood"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="svc-alias">Search keywords</Label>
              <Input
                id="svc-alias"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="blood count hb hemogram"
                disabled={submitting || isOffline}
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <Checkbox
                checked={requiresReport}
                onCheckedChange={(checked) =>
                  setRequiresReport(checked === true)
                }
                disabled={submitting || isOffline}
              />
              Requires lab / radiology report
            </label>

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
              {submitting ? "Saving..." : "Save service"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PackageDialog({
  open,
  editing,
  isOffline,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: PackageRow | null;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (message: string) => void;
}) {
  const { canQuery } = useSession();
  const activeServices = useQuery(
    api.services.listActive,
    open && canQuery ? {} : "skip"
  );
  const upsertPackage = useMutation(api.packages.upsertPackage);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [alias, setAlias] = useState("");
  const [rateRupees, setRateRupees] = useState("");
  const [selectedIds, setSelectedIds] = useState<Id<"services">[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCode(editing?.code ?? "");
      setName(editing?.name ?? "");
      setAlias(editing?.alias ?? "");
      setRateRupees(editing ? paiseToRupeesInput(editing.pricePaise) : "");
      setSelectedIds(editing?.serviceIds ?? []);
      setError(null);
    }
  }, [open, editing]);

  function toggleServiceId(id: Id<"services">) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const pricePaise = rupeesInputToPaise(rateRupees);
    if (pricePaise === null) {
      setError("Enter a valid bundle rate (up to 2 decimal places).");
      return;
    }

    setSubmitting(true);
    try {
      await upsertPackage({
        packageId: editing?._id,
        expectedVersion: editing?.version,
        code,
        name,
        alias: alias || undefined,
        serviceIds: selectedIds,
        pricePaise,
      });
      onOpenChange(false);
      onSaved(
        editing
          ? `Updated package ${code.trim().toUpperCase()}.`
          : `Added package ${code.trim().toUpperCase()}.`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save package."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit package" : "Add package"}</DialogTitle>
          <DialogDescription>
            Bundle active services under one fixed rate.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pkg-code">Code</Label>
                <Input
                  id="pkg-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. PKG-FEVER"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pkg-rate">Bundle rate (₹)</Label>
                <Input
                  id="pkg-rate"
                  type="text"
                  inputMode="decimal"
                  value={rateRupees}
                  onChange={(e) => setRateRupees(e.target.value)}
                  placeholder="1100"
                  className="text-right tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pkg-name">Name</Label>
              <Input
                id="pkg-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Fever Screening Profile"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pkg-alias">Search keywords</Label>
              <Input
                id="pkg-alias"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="fever profile package"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Included services ({selectedIds.length})</Label>
              <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border">
                {(activeServices ?? []).length === 0 ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">
                    No active services available.
                  </p>
                ) : (
                  (activeServices ?? []).map((svc) => (
                    <label
                      key={svc._id}
                      className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-hover"
                    >
                      <span className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedIds.includes(svc._id)}
                          onCheckedChange={() => toggleServiceId(svc._id)}
                          disabled={submitting || isOffline}
                        />
                        <span>{svc.name}</span>
                      </span>
                      <span className="opd-mono text-xs text-muted-foreground">
                        {svc.code}
                      </span>
                    </label>
                  ))
                )}
              </div>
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
              {submitting ? "Saving..." : "Save package"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
