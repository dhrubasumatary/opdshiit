import { useEffect, useState } from "react";
import { useMutation, usePaginatedQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  SERVICE_DEPARTMENTS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { SimpleRichEditor } from "../components/SimpleRichEditor";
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

export function AdminTemplatesTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Doc<"reportTemplates"> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    results: templates,
    status,
    loadMore,
  } = usePaginatedQuery(api.templates.listAll, {}, { initialNumItems: 25 });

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
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] text-[#64747C]">
          Rich text and table templates used in Result entry (editable without code changes).
        </p>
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

      <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Code</TableHead>
              <TableHead>Template</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {status === "LoadingFirstPage" &&
              Array.from({ length: 4 }).map((_, idx) => (
                <TableRow key={idx} className="hover:bg-transparent">
                  <TableCell colSpan={6}>
                    <div className="opd-skel h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {status !== "LoadingFirstPage" && templates.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="py-8 text-center text-[#64747C]">
                  No report templates configured yet.
                </TableCell>
              </TableRow>
            )}

            {templates.map((tpl) => (
              <TableRow key={tpl._id}>
                <TableCell className="tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                  {tpl.code}
                </TableCell>
                <TableCell>
                  <div className="text-[#111C21]">{tpl.name}</div>
                  {tpl.serviceCode && (
                    <div className="tabular-nums text-[12px] text-[#64747C] whitespace-nowrap">
                      {tpl.serviceCode}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-[#43535B] whitespace-nowrap">
                  {DEPARTMENT_LABELS[tpl.department]}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {tpl.isActive ? (
                    <span className="text-[#111C21]">Active</span>
                  ) : (
                    <Badge variant="destructive">Inactive</Badge>
                  )}
                </TableCell>
                <TableCell className="tabular-nums text-[#64747C] whitespace-nowrap">
                  {formatIstDateTime(tpl.updatedAt)}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-4">
                    <Button
                      variant="link"
                      disabled={isOffline || busyId === tpl._id}
                      onClick={() => {
                        setEditing(tpl);
                        setDialogOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="link"
                      disabled={isOffline || busyId === tpl._id}
                      onClick={() => void handleToggle(tpl)}
                    >
                      {tpl.isActive ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {status === "CanLoadMore" && (
          <div className="flex justify-center border-t border-[#DCE2E6] py-3">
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
      <DialogContent className="max-w-[760px]">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit template" : "Add template"}</DialogTitle>
          <DialogDescription>
            Sanitized on save. Use simple tables for blood tests and headings for narrative reports.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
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
              <Label>Template content</Label>
              <button
                type="button"
                onClick={() => setRawHtmlMode((mode) => !mode)}
                className="text-[12px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
              >
                {rawHtmlMode ? "Visual editor" : "Edit HTML"}
              </button>
            </div>

            {rawHtmlMode ? (
              <textarea
                value={contentHtml}
                onChange={(e) => setContentHtml(e.target.value)}
                rows={10}
                className="w-full rounded-[6px] border border-[#BFCAD0] bg-white p-3 font-mono text-[13px] text-[#111C21]"
                disabled={submitting || isOffline}
              />
            ) : (
              <div className="max-h-[300px] overflow-y-auto">
                <SimpleRichEditor
                  value={contentHtml}
                  onChange={setContentHtml}
                  minHeightClass="min-h-[200px]"
                  ariaLabel="Template editor"
                />
              </div>
            )}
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
              {submitting ? "Saving..." : "Save template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
