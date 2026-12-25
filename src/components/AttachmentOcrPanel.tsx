import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { extractErrorMessage } from "../App";
import {
  extractTextOffline,
  matchExtractedTextToRows,
  type OcrCandidateMatch,
} from "../lib/ocrExtract";
import type { StructuredReportRow } from "../lib/reportTable";
import { useSession } from "../lib/session";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { StatusDot } from "./ui/status-dot";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentOcrPanel({
  labNo,
  patientId,
  structuredRows,
  canWrite,
  isOffline,
  onApplyMatches,
  triggerOnly = false,
}: {
  labNo: string;
  patientId: Id<"patients">;
  structuredRows: ReadonlyArray<StructuredReportRow> | null;
  canWrite: boolean;
  isOffline: boolean;
  onApplyMatches: (
    updates: Array<{ rowId: string; value: string; needsReview: boolean }>
  ) => void;
  triggerOnly?: boolean;
}) {
  const { canQuery } = useSession();
  const attachments = useQuery(
    api.attachments.listByLabNo,
    canQuery ? { labNo } : "skip"
  );
  const generateUploadUrl = useMutation(api.attachments.generateUploadUrl);
  const attachToLabNo = useMutation(api.attachments.attachToLabNo);
  const removeAttachment = useMutation(api.attachments.removeAttachment);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const [activeDoc, setActiveDoc] = useState<{
    fileName: string;
    mimeType: string;
    url: string;
  } | null>(null);
  const [mobilePane, setMobilePane] = useState<"doc" | "values">("values");
  const [extracting, setExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState("");
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string | null>(null);
  const [rawText, setRawText] = useState("");
  const [matches, setMatches] = useState<OcrCandidateMatch[]>([]);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  async function uploadFile(file: File) {
    if (!canWrite || isOffline) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      toast.error("Upload PDF, PNG, JPG, or WebP.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Max file size is 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload failed.");
      const { storageId } = (await res.json()) as {
        storageId: Id<"_storage">;
      };
      await attachToLabNo({
        labNo,
        patientId,
        storageId,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      toast.success(`Attached ${file.name}.`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not attach file."));
    } finally {
      setUploading(false);
    }
  }

  async function openVerifier(doc: {
    fileName: string;
    mimeType: string;
    url: string;
  }) {
    setActiveDoc(doc);
    setMobilePane("values");
    setRawText("");
    setMatches([]);
    setPagePreviewUrl(null);
    setZoom(1);
    setRotation(0);

    setExtracting(true);
    setExtractStatus("Reading file...");
    try {
      const result = await extractTextOffline(
        doc.url,
        doc.mimeType,
        setExtractStatus
      );
      setRawText(result.text);
      if (result.pageImageUrl) setPagePreviewUrl(result.pageImageUrl);
      if (structuredRows && structuredRows.length > 0) {
        setMatches(matchExtractedTextToRows(result.text, structuredRows));
      }
    } catch (err) {
      toast.error(
        extractErrorMessage(
          err,
          "Could not extract text automatically. Compare side by side."
        )
      );
    } finally {
      setExtracting(false);
      setExtractStatus("");
    }
  }

  function applySelected() {
    const selected = matches.filter((m) => m.accepted && m.extractedValue.trim());
    if (selected.length === 0) {
      toast.error("Select at least one value.");
      return;
    }
    onApplyMatches(
      selected.map((m) => ({
        rowId: m.rowId,
        value: m.extractedValue.trim(),
        needsReview: m.confidence === "review",
      }))
    );
    toast.success(`Applied ${selected.length} value${selected.length === 1 ? "" : "s"}.`);
    setActiveDoc(null);
  }

  const list = attachments ?? [];

  if (!canWrite && list.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canWrite && (
        <>
          <Input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void uploadFile(file);
            }}
            className="hidden"
            aria-label="Attach scan"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={uploading || isOffline}
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5 text-secondary-foreground"
          >
            {uploading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Paperclip className="size-3.5" />
            )}
            <span>{uploading ? "Uploading..." : "Attach scan"}</span>
          </Button>
        </>
      )}

      {!triggerOnly &&
        list.map((doc) => {
          const isPdf = doc.mimeType === "application/pdf";
          return (
            <div
              key={doc._id}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-muted/70 px-2.5 text-xs"
            >
              {isPdf ? (
                <FileText className="size-3 text-dept-hema" />
              ) : (
                <ImageIcon className="size-3 text-dept-rad" />
              )}
              <Button
                type="button"
                variant="link"
                size="sm"
                title={`${doc.fileName} (${formatFileSize(doc.sizeBytes)})`}
                disabled={!doc.url}
                onClick={() =>
                  doc.url &&
                  void openVerifier({
                    fileName: doc.fileName,
                    mimeType: doc.mimeType,
                    url: doc.url,
                  })
                }
                className="max-w-36 truncate px-0 text-xs font-medium text-foreground hover:no-underline"
              >
                {doc.fileName}
              </Button>
              {canWrite && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={isOffline}
                  aria-label={`Remove ${doc.fileName}`}
                  onClick={() => {
                    void removeAttachment({ attachmentId: doc._id })
                      .then(() => toast.success(`Removed ${doc.fileName}.`))
                      .catch((err) =>
                        toast.error(
                          extractErrorMessage(err, "Could not remove file.")
                        )
                      );
                  }}
                  className="size-5 rounded-full text-muted-foreground hover:text-destructive-text"
                >
                  <Trash2 className="size-3" />
                </Button>
              )}
            </div>
          );
        })}

      <Dialog
        open={activeDoc !== null}
        onOpenChange={(open) => {
          if (!open) setActiveDoc(null);
        }}
      >
        <DialogContent className="max-w-5xl p-0">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <DialogTitle>Review scanned values</DialogTitle>
                <DialogDescription>{activeDoc?.fileName}</DialogDescription>
              </div>
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Mobile view"
                value={mobilePane}
                onValueChange={(v) => {
                  if (v) setMobilePane(v as "doc" | "values");
                }}
                className="lg:hidden"
              >
                <ToggleGroupItem value="doc">Document</ToggleGroupItem>
                <ToggleGroupItem value="values">Values</ToggleGroupItem>
              </ToggleGroup>
            </div>
          </DialogHeader>

          <DialogBody className="grid max-h-[72dvh] grid-cols-1 gap-0 overflow-hidden p-0 lg:grid-cols-2">
            <div
              className={cn(
                "opd-stage-desk relative min-h-80 items-center justify-center overflow-auto p-4",
                mobilePane === "doc" ? "flex" : "hidden lg:flex"
              )}
            >
              {activeDoc &&
                (activeDoc.mimeType === "application/pdf" && !pagePreviewUrl ? (
                  <object
                    data={activeDoc.url}
                    type="application/pdf"
                    aria-label={activeDoc.fileName}
                    className="h-full min-h-96 w-full rounded-lg bg-card"
                  >
                    <p className="p-6 text-center text-sm text-secondary-foreground">
                      <a
                        href={activeDoc.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-primary underline"
                      >
                        Open PDF in tab
                      </a>
                    </p>
                  </object>
                ) : (
                  <img
                    src={pagePreviewUrl ?? activeDoc.url}
                    alt={activeDoc.fileName}
                    style={{
                      transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      transformOrigin: "center center",
                    }}
                    className="max-h-full max-w-full rounded-lg bg-card object-contain opd-paper-shadow transition-transform duration-150"
                  />
                ))}

              <div className="opd-glass-pill absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full px-1.5 py-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                  aria-label="Zoom out"
                  className="rounded-full"
                >
                  <ZoomOut className="size-3.5" />
                </Button>
                <span className="w-11 text-center text-xs text-foreground tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                  aria-label="Zoom in"
                  className="rounded-full"
                >
                  <ZoomIn className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  aria-label="Rotate"
                  className="rounded-full"
                >
                  <RotateCw className="size-3.5" />
                </Button>
              </div>
            </div>

            <div
              className={cn(
                "min-h-80 flex-col overflow-y-auto bg-card p-4",
                mobilePane === "values" ? "flex" : "hidden lg:flex"
              )}
            >
              {extracting ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
                  <Loader2 className="size-5 animate-spin text-primary" />
                  <p className="text-sm text-foreground">
                    {extractStatus || "Reading..."}
                  </p>
                </div>
              ) : structuredRows && matches.length > 0 ? (
                <div className="divide-y divide-border/60">
                  {matches.map((match) => (
                    <div
                      key={match.rowId}
                      title={match.rawLine}
                      className={cn(
                        "flex items-center gap-3 py-2.5 text-sm",
                        match.confidence === "review" && "border-l-2 border-l-warning pl-2"
                      )}
                    >
                      <Checkbox
                        checked={match.accepted}
                        onCheckedChange={(checked) =>
                          setMatches((prev) =>
                            prev.map((m) =>
                              m.rowId === match.rowId
                                ? { ...m, accepted: checked === true }
                                : m
                            )
                          )
                        }
                      />
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="truncate font-medium text-foreground">
                          {match.parameter}
                        </span>
                        {match.confidence === "review" && (
                          <StatusDot tone="warn" label="Verify" dotOnly />
                        )}
                      </div>
                      <Input
                        value={match.extractedValue}
                        onChange={(e) =>
                          setMatches((prev) =>
                            prev.map((m) =>
                              m.rowId === match.rowId
                                ? { ...m, extractedValue: e.target.value }
                                : m
                            )
                          )
                        }
                        className="w-24 border-transparent bg-muted/50 text-right tabular-nums shadow-none focus-visible:border-primary focus-visible:bg-card"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm font-medium text-foreground">
                    {structuredRows ? "No automatic matches" : "Extracted text"}
                  </p>
                  {rawText && (
                    <pre className="opd-mono max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-xs text-secondary-foreground">
                      {rawText}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </DialogBody>

          <DialogFooter>
            <Button variant="outline" onClick={() => setActiveDoc(null)}>
              Close
            </Button>
            {structuredRows && matches.length > 0 && canWrite && (
              <Button disabled={extracting} onClick={applySelected}>
                Apply ({matches.filter((m) => m.accepted).length})
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
