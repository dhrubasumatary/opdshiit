import { useEffect, useState } from "react";
import { useMutation, usePaginatedQuery } from "convex/react";
import { FileText, Loader2, MoreHorizontal } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  SERVICE_DEPARTMENTS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { DepartmentBadge } from "../components/DepartmentBadge";
import { EmptyState } from "../components/EmptyState";
import { SimpleRichEditor } from "../components/SimpleRichEditor";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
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
import { Textarea } from "../components/ui/textarea";
import { formatIstDateTime } from "../lib/format";
import { useSession } from "../lib/session";

export function AdminTemplatesTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const { canQuery } = useSession();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Doc<"reportTemplates"> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    results: templates,
    status,
    loadMore,
  } = usePaginatedQuery(api.templates.listAll, canQuery ? {} : "skip", {
    initialNumItems: 25,
  });

  const setTemplateActive = useMutation(api.templates.setTemplateActive);

  async function handleToggle(tpl: Doc<"reportTemplates">) {
    if (isOffline) return;
    setBusyId(tpl._id);
    try {
      await setTemplateActive({ templateId: tpl._id, isActive: !tpl.isActive });
      onNotice(
        "success",
        `${tpl.isActive ? "Deactivated" : "Activated"} template ${tpl.code}.`
      );
    } catch (err) {
      onNotice("error", extractErrorMessage(err, "Could not update template."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button
          disabled={isOffline}
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
        >
          Add template
        </Button>
      </div>

      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="hidden sm:table-cell">Code</TableHead>
              <TableHead>Template</TableHead>
              <TableHead className="hidden md:table-cell">Department</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {status === "LoadingFirstPage" &&
              Array.from({ length: 4 }).map((_, idx) => (
                <TableRow key={idx} className="hover:bg-transparent">
                  <TableCell colSpan={6}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {status !== "LoadingFirstPage" && templates.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="p-0">
                  <EmptyState
                    icon={FileText}
                    title="No templates yet"
                  />
                </TableCell>
              </TableRow>
            )}

            {templates.map((tpl) => (
              <TableRow key={tpl._id}>
                <TableCell className="opd-mono hidden whitespace-nowrap text-xs font-medium text-foreground sm:table-cell">
                  {tpl.code}
                </TableCell>
                <TableCell>
                  <div className="font-medium text-foreground">{tpl.name}</div>
                  {tpl.serviceCode && (
                    <div className="opd-mono whitespace-nowrap text-xs text-muted-foreground">
                      {tpl.serviceCode}
                    </div>
                  )}
                </TableCell>
                <TableCell className="hidden whitespace-nowrap md:table-cell">
                  <DepartmentBadge department={tpl.department} />
                </TableCell>
                <TableCell className="hidden whitespace-nowrap sm:table-cell">
                  {tpl.isActive ? (
                    <StatusDot tone="ok" label="Active" />
                  ) : (
                    <StatusDot tone="crit" label="Inactive" />
                  )}
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground tabular-nums lg:table-cell">
                  {formatIstDateTime(tpl.updatedAt)}
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={isOffline || busyId === tpl._id}
                        aria-label={`Actions for ${tpl.code}`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          setEditing(tpl);
                          setDialogOpen(true);
                        }}
                      >
                        Edit template
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant={tpl.isActive ? "destructive" : "default"}
                        onSelect={() => void handleToggle(tpl)}
                      >
                        {tpl.isActive ? "Deactivate" : "Activate"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {status === "CanLoadMore" && (
          <div className="flex justify-center border-t border-border py-3">
            <Button variant="outline" size="sm" onClick={() => loadMore(25)}>
              Load more
            </Button>
          </div>
        )}
      </section>

      <TemplateDialog
        open={dialogOpen}
        editing={editing}
        isOffline={isOffline}
        onOpenChange={setDialogOpen}
        onSaved={(message) => onNotice("success", message)}
      />
    </div>
  );
}

function TemplateDialog({
  open,
  editing,
  isOffline,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: Doc<"reportTemplates"> | null;
  isOffline: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (message: string) => void;
}) {
  const upsertTemplate = useMutation(api.templates.upsertTemplate);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] =
    useState<ServiceDepartmentValue>("hematology");
  const [serviceCode, setServiceCode] = useState("");
  const [contentHtml, setContentHtml] = useState("");
  const [rawHtmlMode, setRawHtmlMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCode(editing?.code ?? "");
      setName(editing?.name ?? "");
      setDepartment(editing?.department ?? "hematology");
      setServiceCode(editing?.serviceCode ?? "");
      setContentHtml(
        editing?.contentHtml ??
          "<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference</th></tr></thead><tbody><tr><td></td><td></td><td></td><td></td></tr></tbody></table>"
      );
      setRawHtmlMode(false);
      setError(null);
    }
  }, [open, editing]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await upsertTemplate({
        templateId: editing?._id,
        expectedVersion: editing?.version,
        code,
        name,
        department,
        serviceCode: serviceCode || undefined,
        contentHtml,
      });
      onOpenChange(false);
      onSaved(
        editing
          ? `Updated template ${code.trim().toUpperCase()}.`
          : `Added template ${code.trim().toUpperCase()}.`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save template."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit template" : "Add template"}</DialogTitle>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
          noValidate
        >
          <DialogBody className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="tpl-code">Code</Label>
                <Input
                  id="tpl-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. TPL-CBC"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tpl-dept">Department</Label>
                <Select
                  value={department}
                  onValueChange={(value) =>
                    setDepartment(value as ServiceDepartmentValue)
                  }
                  disabled={submitting || isOffline}
                >
                  <SelectTrigger id="tpl-dept">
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
                <Label htmlFor="tpl-svc">Default service code</Label>
                <Input
                  id="tpl-svc"
                  value={serviceCode}
                  onChange={(e) => setServiceCode(e.target.value)}
                  placeholder="e.g. CBC"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tpl-name">Template name</Label>
              <Input
                id="tpl-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Complete Blood Count (CBC)"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="tpl-source-html">Template content</Label>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => setRawHtmlMode((mode) => !mode)}
                >
                  {rawHtmlMode ? "Visual" : "Source"}
                </Button>
              </div>

              {rawHtmlMode ? (
                <Textarea
                  id="tpl-source-html"
                  value={contentHtml}
                  onChange={(e) => setContentHtml(e.target.value)}
                  rows={10}
                  className="opd-mono text-xs"
                  disabled={submitting || isOffline}
                />
              ) : (
                <SimpleRichEditor
                  value={contentHtml}
                  onChange={setContentHtml}
                  minHeightClass="min-h-48"
                  contentClassName="max-h-72 overflow-y-auto"
                  ariaLabel="Template editor"
                />
              )}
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
              {submitting ? "Saving..." : "Save template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
