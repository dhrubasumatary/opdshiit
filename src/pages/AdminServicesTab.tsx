import { useEffect, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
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
import { formatPaise } from "../lib/format";
import { cn } from "../lib/utils";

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
  } = usePaginatedQuery(api.services.listAll, {}, { initialNumItems: 25 });

  const {
    results: packages,
    status: packagesStatus,
    loadMore: loadMorePackages,
  } = usePaginatedQuery(
    api.packages.listAll,
    subTab === "packages" ? {} : "skip",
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant={subTab === "services" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setSubTab("services")}
            className={cn(subTab === "services" && "text-[#111C21]")}
          >
            Services
          </Button>
          <Button
            variant={subTab === "packages" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setSubTab("packages")}
            className={cn(subTab === "packages" && "text-[#111C21]")}
          >
            Packages
          </Button>
        </div>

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
        <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Department</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {servicesStatus === "LoadingFirstPage" &&
                Array.from({ length: 4 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell colSpan={6}>
                      <div className="opd-skel h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}

              {servicesStatus !== "LoadingFirstPage" && services.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-8 text-center text-[#64747C]">
                    No services configured yet.
                  </TableCell>
                </TableRow>
              )}

              {services.map((svc) => (
                <TableRow key={svc._id}>
                  <TableCell className="tabular-nums font-medium text-[#111C21]">
                    {svc.code}
                  </TableCell>
                  <TableCell className="text-[#111C21]">{svc.name}</TableCell>
                  <TableCell className="text-[#43535B]">
                    {DEPARTMENT_LABELS[svc.department]}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[#111C21] whitespace-nowrap">
                    {formatPaise(svc.pricePaise)}
                  </TableCell>
                  <TableCell>
                    {svc.isActive ? (
                      <span className="text-[#111C21]">Active</span>
                    ) : (
                      <Badge variant="destructive">Inactive</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-4">
                      <Button
                        variant="link"
                        disabled={isOffline || busyId === svc._id}
                        onClick={() => {
                          setEditingService(svc);
                          setServiceDialogOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="link"
                        disabled={isOffline || busyId === svc._id}
                        onClick={() => void toggleService(svc)}
                      >
                        {svc.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {servicesStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-[#DCE2E6] py-3">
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
        <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Includes</TableHead>
                <TableHead className="text-right">Bundle rate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {packagesStatus === "LoadingFirstPage" &&
                Array.from({ length: 3 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell colSpan={6}>
                      <div className="opd-skel h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}

              {packagesStatus !== "LoadingFirstPage" && packages.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-8 text-center text-[#64747C]">
                    No packages configured yet.
                  </TableCell>
                </TableRow>
              )}

              {packages.map((pkg) => (
                <TableRow key={pkg._id}>
                  <TableCell className="tabular-nums font-medium text-[#111C21]">
                    {pkg.code}
                  </TableCell>
                  <TableCell className="text-[#111C21]">{pkg.name}</TableCell>
                  <TableCell className="text-[#64747C] text-[13px]">
                    {pkg.includedServices.map((s) => s.code).join(", ")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[#111C21] whitespace-nowrap">
                    {formatPaise(pkg.pricePaise)}
                  </TableCell>
                  <TableCell>
                    {pkg.isActive ? (
                      <span className="text-[#111C21]">Active</span>
                    ) : (
                      <Badge variant="destructive">Inactive</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-4">
                      <Button
                        variant="link"
                        disabled={isOffline || busyId === pkg._id}
                        onClick={() => {
                          setEditingPackage(pkg);
                          setPackageDialogOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="link"
                        disabled={isOffline || busyId === pkg._id}
                        onClick={() => void togglePackage(pkg)}
                      >
                        {pkg.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {packagesStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-[#DCE2E6] py-3">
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
  const [department, setDepartment] = useState<ServiceDepartmentValue>("hematology");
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
            Rates are stored internally in integer paise.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="grid grid-cols-2 gap-3">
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

          <div className="grid grid-cols-2 gap-3">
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

          <label className="inline-flex items-center gap-2 text-[14px] text-[#111C21] cursor-pointer">
            <input
              type="checkbox"
              checked={requiresReport}
              onChange={(e) => setRequiresReport(e.target.checked)}
              disabled={submitting || isOffline}
              className="size-4 accent-[#0B5D6B]"
            />
            Requires lab / radiology report
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] text-[#B42318]"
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
  const activeServices = useQuery(api.services.listActive, {});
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

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="grid grid-cols-2 gap-3">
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
            <div className="max-h-44 overflow-y-auto rounded-[6px] border border-[#DCE2E6] divide-y divide-[#DCE2E6]">
              {(activeServices ?? []).length === 0 ? (
                <p className="px-3 py-2 text-[14px] text-[#64747C]">
                  No active services available.
                </p>
              ) : (
                (activeServices ?? []).map((svc) => (
                  <label
                    key={svc._id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-[14px] hover:bg-[#EEF2F5] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(svc._id)}
                        onChange={() => toggleServiceId(svc._id)}
                        disabled={submitting || isOffline}
                        className="size-4 accent-[#0B5D6B]"
                      />
                      <span>{svc.name}</span>
                    </span>
                    <span className="text-[12px] tabular-nums text-[#64747C]">
                      {svc.code}
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] text-[#B42318]"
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
              {submitting ? "Saving..." : "Save package"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
