import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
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
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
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
  initialMobileHint,
  idempotencyKey,
  isOffline,
  onCancel,
  onOpenExisting,
  onSaved,
}: {
  mode: "register" | "edit";
  initialPatient: Doc<"patients"> | null;
  initialMobileHint: string;
  idempotencyKey: string;
  isOffline: boolean;
  onCancel: () => void;
  onOpenExisting: (id: Id<"patients">) => void;
  onSaved: (id: Id<"patients">, message: string) => void;
}) {
  const createPatient = useMutation(api.patients.create);
  const updatePatient = useMutation(api.patients.update);

  const [fullName, setFullName] = useState(initialPatient?.fullName ?? "");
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

  const [moreOpen, setMoreOpen] = useState(false);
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
    mode === "register" && /^\d{10}$/.test(normalizedMobile)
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
      setError("Enter a valid age (e.g. 34, 34Y, 6M, or 12D).");
      return;
    }

    const monthsOverride = ageMonths.trim() ? Number(ageMonths) : undefined;
    const daysOverride = ageDays.trim() ? Number(ageDays) : undefined;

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

  return (
    <div className="mx-auto max-w-xl px-6 py-8">
      <div className="mb-5 flex items-center justify-between border-b border-border pb-3">
        <h1 className="text-xl font-semibold text-foreground">
          {mode === "register" ? "New patient" : "Edit patient"}
        </h1>
        <Button
          variant="ghost"
          size="sm"
          onClick={onCancel}
          disabled={submitting}
        >
          Back
        </Button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pt-name">Name</Label>
          <Input
            id="pt-name"
            type="text"
            autoFocus
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            disabled={submitting || isOffline}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pt-mobile">Mobile</Label>
          <Input
            id="pt-mobile"
            type="tel"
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
            <Label>Gender</Label>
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
            <Label htmlFor="pt-age">Age</Label>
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

          <CollapsibleContent className="grid grid-cols-2 gap-4 pt-4">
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
              <Label htmlFor="pt-dob">DOB</Label>
              <Input
                id="pt-dob"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="tabular-nums"
                disabled={submitting || isOffline}
              />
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

            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="pt-doctor">Doctor</Label>
              <Input
                id="pt-doctor"
                value={doctor}
                onChange={(e) => setDoctor(e.target.value)}
                disabled={submitting || isOffline}
              />
            </div>

            <div className="col-span-2 space-y-1.5">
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

            <div className="col-span-2 space-y-1.5">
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
    </div>
  );
}
