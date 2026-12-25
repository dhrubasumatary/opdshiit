import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Loader2, Trash2, Upload } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { extractErrorMessage } from "../App";
import { useSession } from "../lib/session";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Skeleton } from "../components/ui/skeleton";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const WORKFLOW_DESCRIPTIONS = {
  full_hospital: "Separate desks for billing, sample collection, lab entry, and sign-off.",
  doctor_led_lab: "Compact clinic setup where doctors review and sign reports directly.",
  opd_only: "Consultations and billing without lab sample tracking.",
} as const;

export function AdminFacilityTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const { canQuery } = useSession();
  const facility = useQuery(api.facility.get, canQuery ? {} : "skip");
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
  const [workflowMode, setWorkflowMode] = useState<
    "full_hospital" | "doctor_led_lab" | "opd_only"
  >("full_hospital");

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
    setWorkflowMode(facility.workflowMode ?? "full_hospital");
    setInitialized(true);
  }, [facility, initialized]);

  async function handleLogoPicked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || isOffline) return;
    setError(null);

    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setError("Upload a PNG, JPG, or WebP logo image.");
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
      if (!res.ok) throw new Error("Logo upload failed.");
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
      setError("Offline — cannot save until connection returns.");
      return;
    }
    const marginNum = Number(preprintedTopMarginMm);
    if (!Number.isFinite(marginNum) || marginNum < 0 || marginNum > 100) {
      setError("Top margin must be between 0 and 100 mm.");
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
        workflowMode,
      });
      setPendingLogoId(null);
      setPendingLogoPreview(null);
      setRemoveLogo(false);
      onNotice("success", "Branding saved.");
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save settings."));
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
      className="max-w-4xl space-y-8 pb-2"
    >
      <SettingsSection
        title="Clinic setup"
        description="Choose how your clinic organizes front desk and lab flow."
      >
        <div className="space-y-2">
          <div className="opd-no-scrollbar max-w-full overflow-x-auto">
            <ToggleGroup
              type="single"
              aria-label="Clinic workflow"
              value={workflowMode}
              onValueChange={(next) => {
                if (next)
                  setWorkflowMode(
                    next as "full_hospital" | "doctor_led_lab" | "opd_only"
                  );
              }}
              disabled={saving || isOffline}
            >
              <ToggleGroupItem value="full_hospital">Full hospital</ToggleGroupItem>
              <ToggleGroupItem value="doctor_led_lab">Doctor-led lab</ToggleGroupItem>
              <ToggleGroupItem value="opd_only">OPD only</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <p className="text-xs text-muted-foreground">
            {WORKFLOW_DESCRIPTIONS[workflowMode]}
          </p>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Clinic identity"
        description="Printed on A4 reports and billing receipts."
      >
        <div className="flex flex-wrap items-center gap-4 rounded-xl bg-ledger p-4">
          <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-card shadow-glass-xs">
            {logoSrc ? (
              <img
                src={logoSrc}
                alt="Hospital logo"
                className="max-h-12 max-w-12 object-contain"
              />
            ) : (
              <span className="text-xs text-muted-foreground">Logo</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="truncate text-sm font-semibold text-foreground">
              {hospitalName || "Clinic name"}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {[cityStatePin, phone].filter(Boolean).join(" · ") || "City · Phone"}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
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
              <Upload className="size-3.5" />
              {uploadingLogo ? "Uploading..." : "Upload"}
            </Button>
            {logoSrc && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove logo"
                disabled={saving || isOffline}
                onClick={() => {
                  setPendingLogoId(null);
                  setPendingLogoPreview(null);
                  setRemoveLogo(true);
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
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
            <Label htmlFor="fac-tagline">Tagline</Label>
            <Input
              id="fac-tagline"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Outpatient & Diagnostic Services"
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-address">Address</Label>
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
            <Label htmlFor="fac-gst">GSTIN</Label>
            <Input
              id="fac-gst"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              disabled={saving || isOffline}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fac-acc">Accreditation</Label>
            <Input
              id="fac-acc"
              value={accreditationLine}
              onChange={(e) => setAccreditationLine(e.target.value)}
              placeholder="e.g. NABL Cert. MC-XXXX"
              disabled={saving || isOffline}
            />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Print defaults"
        description="Paper size and letterhead spacing used when printing."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Receipt paper</Label>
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
            <Label>Report letterhead</Label>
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
        </div>

        {defaultLetterheadMode === "preprinted" && (
          <div className="max-w-xs space-y-1.5">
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
        )}

        <div className="flex items-center gap-3 pt-1">
          <Switch
            id="fac-show-approver"
            checked={showApprover}
            onCheckedChange={setShowApprover}
            disabled={saving || isOffline}
          />
          <Label htmlFor="fac-show-approver" className="cursor-pointer font-normal">
            Show discount approver on patient copy
          </Label>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Footer notes"
        description="Legal notes and disclaimers printed at the bottom."
      >
        <div className="space-y-1.5">
          <Label htmlFor="fac-rep-footer">Report disclaimer</Label>
          <Textarea
            id="fac-rep-footer"
            rows={2}
            value={reportFooterNote}
            onChange={(e) => setReportFooterNote(e.target.value)}
            disabled={saving || isOffline}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fac-rec-footer">Receipt note</Label>
          <Textarea
            id="fac-rec-footer"
            rows={2}
            value={receiptFooterNote}
            onChange={(e) => setReceiptFooterNote(e.target.value)}
            disabled={saving || isOffline}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fac-pcpndt">Ultrasound / PCPNDT declaration</Label>
          <Textarea
            id="fac-pcpndt"
            rows={2}
            value={pcpndtDeclaration}
            onChange={(e) => setPcpndtDeclaration(e.target.value)}
            placeholder="Shown on radiology reports when filled."
            disabled={saving || isOffline}
          />
        </div>
      </SettingsSection>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="opd-glass-dock sticky bottom-3 z-10 flex items-center justify-end gap-3 rounded-2xl border border-glass-border px-4 py-3">
        <Button type="submit" disabled={saving || uploadingLogo || isOffline}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          {saving ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-4 border-t border-border/60 pt-6 first:border-t-0 first:pt-0 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        <p className="text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
