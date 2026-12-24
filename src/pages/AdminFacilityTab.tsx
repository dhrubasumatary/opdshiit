import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Trash2, Upload } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { extractErrorMessage } from "../App";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Separator } from "../components/ui/separator";
import { Skeleton } from "../components/ui/skeleton";
import { Textarea } from "../components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);

export function AdminFacilityTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const facility = useQuery(api.facility.get, {});
  const generateLogoUploadUrl = useMutation(api.facility.generateLogoUploadUrl);
  const updateFacility = useMutation(api.facility.update);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [hospitalName, setHospitalName] = useState("");
  const [tagline, setTagline] = useState("");
  const [addressText, setAddressText] = useState("");
  const [cityStatePin, setCityStatePin] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [registrationNo, setRegistrationNo] = useState("");
  const [gstin, setGstin] = useState("");
  const [accreditationLine, setAccreditationLine] = useState("");
  const [reportFooterNote, setReportFooterNote] = useState("");
  const [receiptFooterNote, setReceiptFooterNote] = useState("");
  const [showApprover, setShowApprover] = useState(false);
  const [defaultReceiptPaper, setDefaultReceiptPaper] = useState<
    "a5" | "thermal80" | "a4"
  >("a5");
  const [defaultLetterheadMode, setDefaultLetterheadMode] = useState<
    "digital" | "preprinted"
  >("digital");
  const [preprintedTopMarginMm, setPreprintedTopMarginMm] = useState("38");
  const [pcpndtDeclaration, setPcpndtDeclaration] = useState("");

  const [pendingLogoId, setPendingLogoId] = useState<Id<"_storage"> | null>(
    null
  );
  const [pendingLogoPreview, setPendingLogoPreview] = useState<string | null>(
    null
  );
  const [removeLogo, setRemoveLogo] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!facility || initialized) return;
    setHospitalName(facility.hospitalName);
    setTagline(facility.tagline ?? "");
    setAddressText(facility.addressLines.join("\n"));
    setCityStatePin(facility.cityStatePin);
    setPhone(facility.phone);
    setEmail(facility.email ?? "");
    setWebsite(facility.website ?? "");
    setRegistrationNo(facility.registrationNo ?? "");
    setGstin(facility.gstin ?? "");
    setAccreditationLine(facility.accreditationLine ?? "");
    setReportFooterNote(facility.reportFooterNote);
    setReceiptFooterNote(facility.receiptFooterNote);
    setShowApprover(facility.showDiscountApproverOnPatientCopy);
    setDefaultReceiptPaper(facility.defaultReceiptPaper);
    setDefaultLetterheadMode(facility.defaultLetterheadMode);
    setPreprintedTopMarginMm(String(facility.preprintedTopMarginMm));
    setPcpndtDeclaration(facility.pcpndtDeclaration ?? "");
    setInitialized(true);
  }, [facility, initialized]);

  async function handleLogoPicked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || isOffline) return;
    setError(null);

    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setError("Upload a PNG, JPG, WebP, or SVG logo image.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError("Logo image must be 2 MB or smaller.");
      return;
    }

    setUploadingLogo(true);
    try {
      const uploadUrl = await generateLogoUploadUrl({});
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) {
        throw new Error("Logo upload failed.");
      }
      const { storageId } = (await res.json()) as {
        storageId: Id<"_storage">;
      };
      setPendingLogoId(storageId);
      setPendingLogoPreview(URL.createObjectURL(file));
      setRemoveLogo(false);
    } catch (err) {
      setError(extractErrorMessage(err, "Could not upload logo."));
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isOffline) {
      setError("Offline — cannot update branding until connection returns.");
      return;
    }
    const marginNum = Number(preprintedTopMarginMm);
    if (!Number.isFinite(marginNum) || marginNum < 0 || marginNum > 100) {
      setError("Pre-printed top margin must be between 0 and 100 mm.");
      return;
    }

    setSaving(true);
    try {
      await updateFacility({
        hospitalName,
        tagline: tagline || undefined,
        addressLines: addressText.split(/\r?\n/),
        cityStatePin,
        phone,
        email: email || undefined,
        website: website || undefined,
        registrationNo: registrationNo || undefined,
        gstin: gstin || undefined,
        accreditationLine: accreditationLine || undefined,
        logoStorageId: pendingLogoId ?? undefined,
        removeLogo,
        reportFooterNote,
        receiptFooterNote,
        showDiscountApproverOnPatientCopy: showApprover,
        defaultReceiptPaper,
        defaultLetterheadMode,
        preprintedTopMarginMm: marginNum,
        pcpndtDeclaration: pcpndtDeclaration || undefined,
      });
      setPendingLogoId(null);
      setPendingLogoPreview(null);
      setRemoveLogo(false);
      onNotice("success", "Hospital branding and print defaults saved.");
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save branding settings."));
    } finally {
      setSaving(false);
    }
  }

  if (facility === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const logoSrc = removeLogo
    ? null
    : pendingLogoPreview ?? facility.logoUrl ?? null;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="max-w-3xl space-y-6 pb-8"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">
          Hospital branding &amp; print defaults
        </h2>
        <p className="text-sm text-muted-foreground">
          Used on A4 diagnostic reports and A5 / 80mm / A4 billing receipts.
          {!facility.isConfigured &&
            " Currently showing demo placeholder values until saved."}
        </p>
      </div>

      {/* Letterhead Identity */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-ledger">
            {logoSrc ? (
              <img
                src={logoSrc}
                alt="Hospital logo preview"
                className="max-h-14 max-w-14 object-contain"
              />
            ) : (
              <span className="text-xs text-muted-foreground">No logo</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => void handleLogoPicked(e)}
              className="hidden"
              aria-label="Upload hospital logo"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploadingLogo || saving || isOffline}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5" strokeWidth={1.6} />
              {uploadingLogo ? "Uploading..." : "Upload logo"}
            </Button>
            {logoSrc && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving || isOffline}
                onClick={() => {
                  setPendingLogoId(null);
                  setPendingLogoPreview(null);
                  setRemoveLogo(true);
                }}
              >
                <Trash2 className="size-3.5" strokeWidth={1.6} />
                Remove
              </Button>
            )}
            <span className="text-xs text-muted-foreground">
              PNG, JPG, WebP, or SVG · max 2 MB
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fac-name">Hospital / lab name</Label>
            <Input
              id="fac-name"
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-tagline">Subtitle / tagline</Label>
            <Input
              id="fac-tagline"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Outpatient & Diagnostic Services"
              disabled={saving || isOffline}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fac-address">Address lines (one per line)</Label>
            <Textarea
              id="fac-address"
              rows={2}
              value={addressText}
              onChange={(e) => setAddressText(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-city">City, state &amp; PIN</Label>
            <Input
              id="fac-city"
              value={cityStatePin}
              onChange={(e) => setCityStatePin(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="fac-phone">Phone</Label>
            <Input
              id="fac-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="tabular-nums"
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-email">Email</Label>
            <Input
              id="fac-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-web">Website</Label>
            <Input
              id="fac-web"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="fac-reg">Registration No</Label>
            <Input
              id="fac-reg"
              value={registrationNo}
              onChange={(e) => setRegistrationNo(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-gst">GSTIN (optional)</Label>
            <Input
              id="fac-gst"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-acc">Accreditation line (optional)</Label>
            <Input
              id="fac-acc"
              value={accreditationLine}
              onChange={(e) => setAccreditationLine(e.target.value)}
              placeholder="e.g. NABL Cert. MC-XXXX"
              disabled={saving || isOffline}
            />
          </div>
        </div>
      </section>

      <Separator />

      {/* Paper & Print Defaults */}
      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-foreground">
          Print defaults
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Default receipt paper</Label>
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Default receipt paper"
              value={defaultReceiptPaper}
              onValueChange={(next) => {
                if (next)
                  setDefaultReceiptPaper(next as "a5" | "thermal80" | "a4");
              }}
              disabled={saving || isOffline}
              className="w-full"
            >
              <ToggleGroupItem value="a5" className="flex-1">
                A5
              </ToggleGroupItem>
              <ToggleGroupItem value="thermal80" className="flex-1">
                80mm
              </ToggleGroupItem>
              <ToggleGroupItem value="a4" className="flex-1">
                A4
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="space-y-1.5">
            <Label>Default report letterhead</Label>
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Default report letterhead"
              value={defaultLetterheadMode}
              onValueChange={(next) => {
                if (next)
                  setDefaultLetterheadMode(next as "digital" | "preprinted");
              }}
              disabled={saving || isOffline}
              className="w-full"
            >
              <ToggleGroupItem value="digital" className="flex-1">
                Digital
              </ToggleGroupItem>
              <ToggleGroupItem value="preprinted" className="flex-1">
                Pre-printed
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fac-top-mm">Pre-printed top margin (mm)</Label>
            <Input
              id="fac-top-mm"
              type="number"
              min={0}
              max={100}
              value={preprintedTopMarginMm}
              onChange={(e) => setPreprintedTopMarginMm(e.target.value)}
              className="tabular-nums"
              disabled={saving || isOffline}
            />
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <Checkbox
            checked={showApprover}
            onCheckedChange={(checked) => setShowApprover(checked === true)}
            disabled={saving || isOffline}
          />
          Show discount approver name on patient receipt copies
        </label>
      </section>

      <Separator />

      {/* Disclaimers */}
      <section className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="fac-rep-footer">Report footer disclaimer</Label>
          <Textarea
            id="fac-rep-footer"
            rows={2}
            value={reportFooterNote}
            onChange={(e) => setReportFooterNote(e.target.value)}
            disabled={saving || isOffline}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fac-rec-footer">Receipt footer note</Label>
          <Textarea
            id="fac-rec-footer"
            rows={2}
            value={receiptFooterNote}
            onChange={(e) => setReceiptFooterNote(e.target.value)}
            disabled={saving || isOffline}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fac-pcpndt">
            Ultrasound / PCPNDT declaration (optional)
          </Label>
          <Textarea
            id="fac-pcpndt"
            rows={2}
            value={pcpndtDeclaration}
            onChange={(e) => setPcpndtDeclaration(e.target.value)}
            placeholder="Printed at the bottom of radiology reports if filled."
            disabled={saving || isOffline}
          />
        </div>
      </section>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={saving || uploadingLogo || isOffline}>
          {saving ? "Saving..." : "Save branding"}
        </Button>
      </div>
    </form>
  );
}
