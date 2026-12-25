import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, Loader2, X } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import {
  formatGenderShort,
  formatPatientAgeLabel,
  normalizeIndianMobile,
  parseCompactAge,
  type PatientGenderValue,
} from "../../../convex/lib/constants";
import { extractErrorMessage } from "../../App";
import { useSession } from "../../lib/session";
import { DatePickerPopover } from "../DatePickerPopover";
import { PageHeader } from "../PageHeader";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../ui/collapsible";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Separator } from "../ui/separator";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import { displayFullName } from "./types";

export function PatientFormView({
  mode,
  initialPatient,
  initialNameHint = "",
  initialMobileHint,
  idempotencyKey,
  isOffline,
  inDialog = false,
  onCancel,
  onOpenExisting,
  onSaved,
}: {
  mode: "register" | "edit";
  initialPatient: Doc<"patients"> | null;
  initialNameHint?: string;
  initialMobileHint: string;
  idempotencyKey: string;
  isOffline: boolean;
  inDialog?: boolean;
  onCancel: () => void;
  onOpenExisting: (id: Id<"patients">) => void;
  onSaved: (id: Id<"patients">, message: string) => void;
}) {
  const { canQuery } = useSession();
  const createPatient = useMutation(api.patients.create);
  const updatePatient = useMutation(api.patients.update);

  const [fullName, setFullName] = useState(
    initialPatient?.fullName ?? initialNameHint
  );
  const [mobile, setMobile] = useState(
    initialPatient?.mobile ?? initialMobileHint
  );
  // Leave gender blank on new registration so reference ranges never silently default to male.
  const [gender, setGender] = useState<PatientGenderValue | "">(
    initialPatient?.gender ?? ""
  );
  const [ageInput, setAgeInput] = useState(
    initialPatient ? formatPatientAgeLabel(initialPatient) : ""
  );

  const hasExtraDetails =
    mode === "edit" &&
    Boolean(
      initialPatient?.title ||
        initialPatient?.secondMobile ||
        initialPatient?.dob ||
        initialPatient?.doctor ||
        (initialPatient?.referredBy && initialPatient.referredBy !== "SELF") ||
        initialPatient?.address ||
        initialPatient?.cityDistrict ||
        initialPatient?.pinCode ||
        initialPatient?.nextOfKin
    );
  const [moreOpen, setMoreOpen] = useState(hasExtraDetails);
  const [title, setTitle] = useState(initialPatient?.title ?? "");
  const [secondMobile, setSecondMobile] = useState(
    initialPatient?.secondMobile ?? ""
  );
  const [dob, setDob] = useState(initialPatient?.dob ?? "");
  const [ageMonths, setAgeMonths] = useState(
    initialPatient?.ageMonths !== undefined
      ? String(initialPatient.ageMonths)
      : ""
  );
  const [ageDays, setAgeDays] = useState(
    initialPatient?.ageDays !== undefined ? String(initialPatient.ageDays) : ""
  );
  const [category, setCategory] = useState(
    initialPatient?.category ?? "GENERAL"
  );
  const [doctor, setDoctor] = useState(initialPatient?.doctor ?? "");
  const [referredBy, setReferredBy] = useState(
    initialPatient?.referredBy ?? "SELF"
  );
  const [address, setAddress] = useState(initialPatient?.address ?? "");
  const [cityDistrict, setCityDistrict] = useState(
    initialPatient?.cityDistrict ?? ""
  );
  const [stateName, setStateName] = useState(initialPatient?.state ?? "ASSAM");
  const [pinCode, setPinCode] = useState(initialPatient?.pinCode ?? "");
  const [nextOfKin, setNextOfKin] = useState(initialPatient?.nextOfKin ?? "");
  const [relation, setRelation] = useState(initialPatient?.relation ?? "");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const normalizedMobile = normalizeIndianMobile(mobile);
  const sharedFamily = useQuery(
    api.patients.findByMobile,
    canQuery && mode === "register" && /^\d{10}$/.test(normalizedMobile)
      ? { mobile: normalizedMobile }
      : "skip"
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isOffline) {
      setError("Offline — cannot save patient until connection returns.");
      return;
    }
    if (fullName.trim().length < 2) {
      setError("Enter the patient's full name.");
      return;
    }
    if (!/^\d{10}$/.test(normalizedMobile)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    if (!gender) {
      setError("Select the patient's gender.");
      return;
    }
    const parsedAge = parseCompactAge(ageInput);
    if (parsedAge === null) {
      setError("Enter a valid age (e.g. 34, 0D, 18M, or 1Y 6M).");
      return;
    }

    // Only keep explicit month/day overrides if the user edited the compact age in the same format
    // matching the initial patient's age label; otherwise trust the freshly parsed compact age.
    const unchangedCompact =
      initialPatient !== null &&
      ageInput.trim().toUpperCase() ===
        formatPatientAgeLabel(initialPatient).toUpperCase();
    const monthsOverride =
      unchangedCompact && ageMonths.trim() ? Number(ageMonths) : undefined;
    const daysOverride =
      unchangedCompact && ageDays.trim() ? Number(ageDays) : undefined;

    const payload = {
      title: title.trim() || undefined,
      fullName: fullName.trim(),
      mobile: normalizedMobile,
      secondMobile: secondMobile.trim() || undefined,
      dob: dob.trim() || undefined,
      ageYears: parsedAge.ageYears,
      ageMonths: parsedAge.ageMonths ?? monthsOverride,
      ageDays: parsedAge.ageDays ?? daysOverride,
      gender,
      category: category.trim() || undefined,
      doctor: doctor.trim() || undefined,
      referredBy: referredBy.trim() || undefined,
      address: address.trim() || undefined,
      cityDistrict: cityDistrict.trim() || undefined,
      state: stateName.trim() || undefined,
      pinCode: pinCode.trim() || undefined,
      nextOfKin: nextOfKin.trim() || undefined,
      relation: relation.trim() || undefined,
    };

    setSubmitting(true);
    try {
      if (mode === "register") {
        const res = await createPatient({
          ...payload,
          idempotencyKey,
        });
        onSaved(res.patientId, `Registered ${res.uhid}.`);
      } else if (initialPatient) {
        await updatePatient({
          patientId: initialPatient._id,
          expectedVersion: initialPatient.version,
          ...payload,
        });
        onSaved(initialPatient._id, "Patient saved.");
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save patient."));
    } finally {
      setSubmitting(false);
    }
  }

  const formBody = (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pt-name">
            Name <span className="text-destructive-text">*</span>
          </Label>
          <Input
            id="pt-name"
            type="text"
            autoFocus={!initialNameHint}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            disabled={submitting || isOffline}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pt-mobile">
            Mobile <span className="text-destructive-text">*</span>
          </Label>
          <Input
            id="pt-mobile"
            type="tel"
            autoFocus={Boolean(initialNameHint) && !initialMobileHint}
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="10-digit mobile"
            className="tabular-nums"
            disabled={submitting || isOffline}
          />
        </div>

        {mode === "register" && sharedFamily && sharedFamily.length > 0 && (
          <Alert variant="warning">
            <AlertDescription className="space-y-1.5">
              <div className="font-medium">
                Already registered on this mobile ({sharedFamily.length})
              </div>
              <div className="space-y-1">
                {sharedFamily.map((member) => (
                  <div
                    key={member._id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-foreground tabular-nums">
                      {displayFullName(member)} ({formatPatientAgeLabel(member)}{" "}
                      · {formatGenderShort(member.gender)})
                    </span>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => onOpenExisting(member._id)}
                    >
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>
              Gender <span className="text-destructive-text">*</span>
            </Label>
            <ToggleGroup
              type="single"
              aria-label="Gender"
              value={gender}
              onValueChange={(next) => {
                if (next) setGender(next as PatientGenderValue);
              }}
              disabled={submitting || isOffline}
              className="w-full"
            >
              <ToggleGroupItem value="male" className="flex-1">
                Male
              </ToggleGroupItem>
              <ToggleGroupItem value="female" className="flex-1">
                Female
              </ToggleGroupItem>
              <ToggleGroupItem value="other" className="flex-1">
                Other
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pt-age">
              Age <span className="text-destructive-text">*</span>
            </Label>
            <Input
              id="pt-age"
              type="text"
              value={ageInput}
              onChange={(e) => setAgeInput(e.target.value)}
              placeholder="e.g. 34Y"
              className="tabular-nums"
              disabled={submitting || isOffline}
            />
          </div>
        </div>

        <Separator />

        <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="link" size="sm">
              {moreOpen ? "− Hide more details" : "+ More details"}
            </Button>
          </CollapsibleTrigger>

          <CollapsibleContent className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pt-title">Title</Label>
              <Input
                id="pt-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mr. / Mrs. / Ms."
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-second-mobile">Second mobile</Label>
              <Input
                id="pt-second-mobile"
                type="tel"
                value={secondMobile}
                onChange={(e) => setSecondMobile(e.target.value)}
                className="tabular-nums"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label>DOB</Label>
              <div className="flex items-center gap-1.5">
                <DatePickerPopover
                  value={dob}
                  onChange={setDob}
                  disabled={submitting || isOffline}
                  ariaLabel="Date of birth"
                  className="h-9 flex-1"
                />
                {dob && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDob("")}
                    aria-label="Clear date of birth"
                    disabled={submitting || isOffline}
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="pt-months">Months</Label>
                <Input
                  id="pt-months"
                  type="number"
                  min="0"
                  max="11"
                  value={ageMonths}
                  onChange={(e) => setAgeMonths(e.target.value)}
                  className="tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pt-days">Days</Label>
                <Input
                  id="pt-days"
                  type="number"
                  min="0"
                  max="31"
                  value={ageDays}
                  onChange={(e) => setAgeDays(e.target.value)}
                  className="tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-category">Category</Label>
              <Input
                id="pt-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-referred">Referred by</Label>
              <Input
                id="pt-referred"
                value={referredBy}
                onChange={(e) => setReferredBy(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pt-doctor">Doctor</Label>
              <Input
                id="pt-doctor"
                value={doctor}
                onChange={(e) => setDoctor(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pt-address">Address</Label>
              <Input
                id="pt-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-city">City / District</Label>
              <Input
                id="pt-city"
                value={cityDistrict}
                onChange={(e) => setCityDistrict(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-state">State</Label>
              <Input
                id="pt-state"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-pin">PIN</Label>
              <Input
                id="pt-pin"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                className="tabular-nums"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pt-relation">Relation</Label>
              <Input
                id="pt-relation"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Spouse / Child / Parent"
                disabled={submitting || isOffline}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pt-kin">Next of kin</Label>
              <Input
                id="pt-kin"
                value={nextOfKin}
                onChange={(e) => setNextOfKin(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || isOffline}>
            {submitting && <Loader2 className="size-4 animate-spin" />}
            {submitting
              ? mode === "register"
                ? "Registering..."
                : "Saving..."
              : mode === "register"
                ? "Register patient"
                : "Save patient"}
          </Button>
        </div>
    </form>
  );

  if (inDialog) {
    return <div className="px-6 py-5">{formBody}</div>;
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title={mode === "register" ? "New patient" : "Edit patient"}
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={submitting}
          >
            <ArrowLeft className="size-3.5" />
            Back
          </Button>
        }
      />

      <Card>
        <CardContent className="p-5 sm:p-6">{formBody}</CardContent>
      </Card>
    </div>
  );
}
