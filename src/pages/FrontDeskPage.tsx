import { useEffect, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  formatGenderShort,
  formatPatientAgeLabel,
  normalizeIndianMobile,
  PATIENT_GENDERS,
  parseCompactAge,
  type PatientGenderValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { useIsOffline } from "../components/OfflineBanner";
import { PatientStrip } from "../components/PatientStrip";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { cn } from "../lib/utils";

type ViewMode = "search" | "patient" | "register" | "edit";

const GENDER_LABELS: Record<PatientGenderValue, string> = {
  male: "Male",
  female: "Female",
  other: "Other",
};

function displayFullName(patient: Doc<"patients">): string {
  return patient.title ? `${patient.title} ${patient.fullName}` : patient.fullName;
}

export function FrontDeskPage() {
  const isOffline = useIsOffline();
  const [view, setView] = useState<ViewMode>("search");
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [selectedPatientId, setSelectedPatientId] = useState<Id<"patients"> | null>(
    null
  );
  const [feedback, setFeedback] = useState<{ text: string; nonce: number } | null>(
    null
  );
  const [registerKey, setRegisterKey] = useState<string>(() => createIdempotencyKey());
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedPatient = useQuery(
    api.patients.getById,
    selectedPatientId ? { patientId: selectedPatientId } : "skip"
  );

  const trimmedTerm = searchTerm.trim();
  const isSearching = trimmedTerm.length >= 2;

  const searchResults = useQuery(
    api.patients.search,
    view === "search" && isSearching ? { term: trimmedTerm } : "skip"
  );

  const {
    results: recentPatients,
    status: recentStatus,
    loadMore: loadMoreRecent,
  } = usePaginatedQuery(
    api.patients.listRecent,
    view === "search" && !isSearching ? {} : "skip",
    { initialNumItems: 10 }
  );

  const displayedList = isSearching ? searchResults ?? [] : recentPatients;
  const listLoading = isSearching
    ? searchResults === undefined
    : recentStatus === "LoadingFirstPage";

  useEffect(() => {
    setHighlightIndex(0);
  }, [trimmedTerm, displayedList.length]);

  // Focus patient search with Ctrl+K / Cmd+K when on Front desk.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setView("search");
        setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function flashSaved(text: string) {
    setFeedback({ text, nonce: Date.now() });
  }

  function openPatient(patientId: Id<"patients">, message?: string) {
    setSelectedPatientId(patientId);
    setView("patient");
    if (message) {
      flashSaved(message);
    } else {
      setFeedback(null);
    }
  }

  function startRegister() {
    setRegisterKey(createIdempotencyKey());
    setFeedback(null);
    setView("register");
  }

  function backToSearch() {
    setView("search");
    setFeedback(null);
    setTimeout(() => searchInputRef.current?.focus(), 0);
  }

  const showStrip =
    (view === "patient" || view === "edit") &&
    selectedPatient !== null &&
    selectedPatient !== undefined;

  return (
    <div className="flex flex-col">
      {showStrip && (
        <PatientStrip
          patient={{
            name: displayFullName(selectedPatient),
            ageLabel: formatPatientAgeLabel(selectedPatient),
            sex: formatGenderShort(selectedPatient.gender),
            uhid: selectedPatient.uhid,
            duesPaise: selectedPatient.duesPaise,
          }}
        />
      )}

      <div className="mx-auto w-full max-w-[760px] px-5 py-8">
        {view === "search" && (
          <div className="pt-8 sm:pt-14">
            <h1 className="mb-4 text-[20px] leading-[28px] font-semibold text-[#111C21]">
              Front desk
            </h1>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (displayedList.length === 0) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHighlightIndex((i) => Math.min(displayedList.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHighlightIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && displayedList[highlightIndex]) {
                    e.preventDefault();
                    openPatient(displayedList[highlightIndex]._id);
                  }
                }}
                placeholder="Search patient by mobile, name, or UHID"
                aria-label="Search patient by mobile, name, or UHID"
                className="h-[44px] text-[15px]"
              />
              <Button size="lg" onClick={startRegister} disabled={isOffline}>
                New patient
              </Button>
            </div>

            <div className="mt-4 overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
              {listLoading ? (
                <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading patients">
                  <div className="opd-skel h-7 w-full" />
                  <div className="opd-skel h-7 w-full" />
                  <div className="opd-skel h-7 w-full" />
                </div>
              ) : displayedList.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-[14px] text-[#64747C]">
                  <span>
                    {isSearching
                      ? `No matching patients for "${trimmedTerm}".`
                      : "No patients registered yet."}
                  </span>
                  <Button
                    variant="link"
                    disabled={isOffline}
                    onClick={startRegister}
                  >
                    New patient
                  </Button>
                </div>
              ) : (
                <>
                  {displayedList.map((patient, index) => (
                    <button
                      key={patient._id}
                      type="button"
                      onClick={() => openPatient(patient._id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors duration-[120ms] cursor-pointer",
                        index > 0 && "border-t border-[#DCE2E6]",
                        index === highlightIndex
                          ? "bg-[#E6F2F4]"
                          : "bg-white hover:bg-[#EEF2F5]"
                      )}
                    >
                      <div className="min-w-0">
                        <span className="text-[14px] font-medium text-[#111C21]">
                          {displayFullName(patient)}
                        </span>
                        <span className="ml-2.5 tabular-nums text-[14px] text-[#64747C]">
                          {formatPatientAgeLabel(patient)} /{" "}
                          {formatGenderShort(patient.gender)} · {patient.mobile}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 tabular-nums text-[14px]",
                          patient.duesPaise > 0
                            ? "font-medium text-[#9A3D08]"
                            : "text-[#64747C]"
                        )}
                      >
                        {patient.duesPaise > 0
                          ? `Due ${formatPaise(patient.duesPaise)}`
                          : patient.uhid}
                      </span>
                    </button>
                  ))}

                  {!isSearching && recentStatus === "CanLoadMore" && (
                    <div className="flex justify-center border-t border-[#DCE2E6] py-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => loadMoreRecent(10)}
                      >
                        Load more
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {view === "patient" && (
          <PatientDetailView
            patient={selectedPatient}
            isOffline={isOffline}
            feedback={feedback}
            onChangePatient={backToSearch}
            onEditPatient={() => {
              setFeedback(null);
              setView("edit");
            }}
            onOpenPatient={(patientId) => openPatient(patientId)}
          />
        )}

        {view === "register" && (
          <PatientFormView
            mode="register"
            initialPatient={null}
            initialMobileHint={
              /^\d{10}$/.test(normalizeIndianMobile(searchTerm))
                ? normalizeIndianMobile(searchTerm)
                : ""
            }
            idempotencyKey={registerKey}
            isOffline={isOffline}
            onCancel={backToSearch}
            onOpenExisting={(patientId) => openPatient(patientId)}
            onSaved={(patientId, message) => openPatient(patientId, message)}
          />
        )}

        {view === "edit" && selectedPatient && (
          <PatientFormView
            mode="edit"
            initialPatient={selectedPatient}
            initialMobileHint=""
            idempotencyKey=""
            isOffline={isOffline}
            onCancel={() => {
              setFeedback(null);
              setView("patient");
            }}
            onOpenExisting={(patientId) => openPatient(patientId)}
            onSaved={(patientId, message) => openPatient(patientId, message)}
          />
        )}

        {view === "edit" && selectedPatient === undefined && (
          <div className="mx-auto max-w-[520px] pt-4" aria-busy="true">
            <div className="opd-skel h-64 w-full rounded-[8px]" />
          </div>
        )}
      </div>
    </div>
  );
}

function PatientDetailView({
  patient,
  isOffline,
  feedback,
  onChangePatient,
  onEditPatient,
  onOpenPatient,
}: {
  patient: Doc<"patients"> | null | undefined;
  isOffline: boolean;
  feedback: { text: string; nonce: number } | null;
  onChangePatient: () => void;
  onEditPatient: () => void;
  onOpenPatient: (id: Id<"patients">) => void;
}) {
  const [familyOpen, setFamilyOpen] = useState(false);

  const familyMembers = useQuery(
    api.patients.findByMobile,
    patient ? { mobile: patient.mobile } : "skip"
  );

  if (patient === undefined) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading patient">
        <div className="opd-skel h-7 w-40" />
        <div className="opd-skel h-48 w-full rounded-[8px]" />
      </div>
    );
  }

  if (patient === null) {
    return (
      <div className="rounded-[8px] border border-[#DCE2E6] bg-white p-6 space-y-3">
        <p className="text-[14px] text-[#B42318]">Patient record was not found.</p>
        <Button variant="outline" onClick={onChangePatient}>
          Back to search
        </Button>
      </div>
    );
  }

  const otherFamily = (familyMembers ?? []).filter((m) => m._id !== patient._id);
  const addressParts = [
    patient.address,
    patient.cityDistrict,
    patient.state,
    patient.pinCode,
  ].filter(Boolean);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
          Patient details
        </h1>
        <Button variant="ghost" size="sm" onClick={onChangePatient}>
          Change patient
        </Button>
      </div>

      {feedback && (
        <div
          key={feedback.nonce}
          role="status"
          className="opd-feedback-wash rounded-[6px] border border-[#DCE2E6] bg-white px-4 py-2 text-[14px] text-[#111C21]"
        >
          {feedback.text}
        </div>
      )}

      <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        <dl className="divide-y divide-[#DCE2E6] text-[14px]">
          <DetailRow label="Mobile" value={patient.mobile} tabular />
          {patient.secondMobile && (
            <DetailRow label="Second mobile" value={patient.secondMobile} tabular />
          )}
          <DetailRow
            label="Age / Gender"
            value={`${formatPatientAgeLabel(patient)} / ${GENDER_LABELS[patient.gender]}`}
            tabular
          />
          {patient.dob && <DetailRow label="Date of birth" value={patient.dob} tabular />}
          <DetailRow label="Category" value={patient.category} />
          <DetailRow label="Referred by" value={patient.referredBy} />
          {patient.doctor && <DetailRow label="Doctor" value={patient.doctor} />}
          <DetailRow
            label="Address"
            value={addressParts.length > 0 ? addressParts.join(", ") : "—"}
          />
          {(patient.nextOfKin || patient.relation) && (
            <DetailRow
              label="Next of kin"
              value={[patient.nextOfKin, patient.relation].filter(Boolean).join(" · ")}
            />
          )}
          <DetailRow label="Registered" value={patient.registeredDate} tabular />
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE2E6] px-5 py-4">
          <span className="text-[14px] text-[#64747C]">
            Billing and receipt printing arrive in Step 3.
          </span>
          <Button onClick={onEditPatient} disabled={isOffline}>
            Edit patient
          </Button>
        </div>
      </section>

      {otherFamily.length > 0 && (
        <div className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
          <button
            type="button"
            aria-expanded={familyOpen}
            onClick={() => setFamilyOpen((open) => !open)}
            className="flex w-full items-center justify-between px-5 py-3 text-[14px] font-medium text-[#111C21] transition-colors duration-[120ms] hover:bg-[#EEF2F5] cursor-pointer"
          >
            <span className="tabular-nums">
              Family on {patient.mobile} ({otherFamily.length})
            </span>
            <span className="text-[#0B5D6B]">{familyOpen ? "Hide" : "Show"}</span>
          </button>

          {familyOpen && (
            <div className="divide-y divide-[#DCE2E6] border-t border-[#DCE2E6]">
              {otherFamily.map((member) => (
                <button
                  key={member._id}
                  type="button"
                  onClick={() => onOpenPatient(member._id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-2.5 text-left text-[14px] transition-colors duration-[120ms] hover:bg-[#EEF2F5] cursor-pointer"
                >
                  <div>
                    <span className="font-medium text-[#111C21]">
                      {displayFullName(member)}
                    </span>
                    <span className="ml-2.5 tabular-nums text-[#64747C]">
                      {formatPatientAgeLabel(member)} / {formatGenderShort(member.gender)}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "tabular-nums",
                      member.duesPaise > 0
                        ? "font-medium text-[#9A3D08]"
                        : "text-[#64747C]"
                    )}
                  >
                    {member.duesPaise > 0
                      ? `Due ${formatPaise(member.duesPaise)}`
                      : member.uhid}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DetailRow({
  label,
  value,
  tabular = false,
}: {
  label: string;
  value: string;
  tabular?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-1 px-5 py-3 sm:grid-cols-3 sm:gap-4">
      <dt className="text-[#64747C]">{label}</dt>
      <dd className={cn("text-[#111C21] sm:col-span-2", tabular && "tabular-nums")}>
        {value}
      </dd>
    </div>
  );
}

function PatientFormView({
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
  const [gender, setGender] = useState<PatientGenderValue>(
    initialPatient?.gender ?? "male"
  );
  const [ageInput, setAgeInput] = useState(
    initialPatient ? formatPatientAgeLabel(initialPatient) : ""
  );

  // Optional fields under "+ More details"
  const [moreOpen, setMoreOpen] = useState(false);
  const [title, setTitle] = useState(initialPatient?.title ?? "");
  const [secondMobile, setSecondMobile] = useState(
    initialPatient?.secondMobile ?? ""
  );
  const [dob, setDob] = useState(initialPatient?.dob ?? "");
  const [ageMonths, setAgeMonths] = useState(
    initialPatient?.ageMonths !== undefined ? String(initialPatient.ageMonths) : ""
  );
  const [ageDays, setAgeDays] = useState(
    initialPatient?.ageDays !== undefined ? String(initialPatient.ageDays) : ""
  );
  const [category, setCategory] = useState(initialPatient?.category ?? "GENERAL");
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
    <div className="mx-auto max-w-[520px] pt-2">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
          {mode === "register" ? "New patient" : "Edit patient"}
        </h1>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
          Back
        </Button>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-[8px] border border-[#DCE2E6] bg-white p-6"
      >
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
          <div className="rounded-[6px] border border-[#F2CFA0] bg-[#FEF6EA] p-3 text-[14px] text-[#9A3D08]">
            <div className="mb-1.5 font-medium">
              Already registered on this mobile ({sharedFamily.length})
            </div>
            <div className="space-y-1">
              {sharedFamily.map((member) => (
                <div
                  key={member._id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="tabular-nums text-[#111C21]">
                    {displayFullName(member)} ({formatPatientAgeLabel(member)} /{" "}
                    {formatGenderShort(member.gender)})
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenExisting(member._id)}
                    className="text-[14px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="pt-gender">Gender</Label>
            <Select
              value={gender}
              onValueChange={(value) => setGender(value as PatientGenderValue)}
              disabled={submitting || isOffline}
            >
              <SelectTrigger id="pt-gender">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PATIENT_GENDERS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {GENDER_LABELS[g]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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

        <div className="pt-1">
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            className="text-[14px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
          >
            {moreOpen ? "− Hide more details" : "+ More details"}
          </button>

          {moreOpen && (
            <div className="grid grid-cols-2 gap-4 pt-4">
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
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] leading-5 text-[#B42318]"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={submitting || isOffline}>
            {submitting
              ? mode === "register"
                ? "Registering..."
                : "Saving..."
              : mode === "register"
                ? "Register patient"
                : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}
