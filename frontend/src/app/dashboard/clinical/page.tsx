"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import {
  ChevronDownIcon,
  MoreHorizontalIcon,
  SearchIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  CarePlanForm,
  ClinicalCaseForm,
  SessionRecordForm,
  type CarePlanFormValues,
  type ClinicalCaseFormValues,
  type SessionRecordFormValues,
} from "@/components/clinical-forms";
import { ListPager } from "@/components/list-pager";
import { Detail, EmptyLine, InlineError, RowsSkeleton, Section } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { STALE_VERSION_MESSAGE, StaleVersionAlert } from "@/components/stale-version-alert";
import {
  isSignable,
  SessionNoteDetails,
  SignatureLine,
  SignSessionNoteConfirmation,
} from "@/components/session-note-signature";
import { StatusBadge, StatusText } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiClientError, apiFetch, isStaleVersion, referenceDataOptions, swrFetcher } from "@/lib/api-client";
import { sessionTime } from "@/lib/dashboard-insights";
import { formatDate, formatEnum, patientName } from "@/lib/format";
import { listPath } from "@/lib/list-path";
import { PATIENT_COUNT_PATH, usePatientLookup } from "@/lib/patient-lookup";
import type {
  CareGoal,
  CarePlan,
  ClinicalCase,
  ClinicalCaseStatus,
  Page,
  Patient,
  PracticeProfile,
  SessionRecord,
  UserView,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const caseStatuses: ClinicalCaseStatus[] = [
  "INTAKE",
  "ACTIVE",
  "PAUSED",
  "DISCHARGED",
];

const CASE_PAGE_SIZE = 20;
const SESSION_PAGE_SIZE = 20;

export default function ClinicalPage() {
  // The switcher offers the most recently opened cases; older ones are reached through the case browser.
  const cases = useSWR<Page<ClinicalCase>>(listPath("/api/clinical-cases", { size: CASE_PAGE_SIZE }), swrFetcher);
  const patientCount = useSWR<Page<Patient>>(PATIENT_COUNT_PATH, swrFetcher, referenceDataOptions);
  const profile = useSWR<PracticeProfile>("/api/practice-profile", swrFetcher, referenceDataOptions);
  const currentUser = useSWR<UserView>("/api/auth/me", swrFetcher, referenceDataOptions);
  const [createCaseOpen, setCreateCaseOpen] = useState(false);
  const [carePlanOpen, setCarePlanOpen] = useState(false);
  // The plan the open form was built from; null when the case has no plan yet.
  const [carePlanBase, setCarePlanBase] = useState<CarePlan | null>(null);
  const [carePlanConflict, setCarePlanConflict] = useState(false);
  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionRecord | null>(null);
  const [sessionConflict, setSessionConflict] = useState(false);
  const [signingSession, setSigningSession] = useState<SessionRecord | null>(null);
  const [viewingSession, setViewingSession] = useState<SessionRecord | null>(null);
  // The case the psychologist picked, as it was when picked; null means the most recently opened case.
  const [pickedCase, setPickedCase] = useState<ClinicalCase | null>(null);
  const [caseBrowserOpen, setCaseBrowserOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ClinicalCaseStatus | "ALL">("ALL");
  const [browsePage, setBrowsePage] = useState(0);
  const [sessionPage, setSessionPage] = useState({ caseId: "", number: 0 });

  // The browser filters by status on the server and pages through every case, not just the recent ones.
  const browsedCases = useSWR<Page<ClinicalCase>>(
    caseBrowserOpen
      ? listPath("/api/clinical-cases", {
        status: statusFilter === "ALL" ? undefined : statusFilter,
        page: browsePage,
        size: CASE_PAGE_SIZE,
      })
      : null,
    swrFetcher
  );

  const recentCases = useMemo(() => cases.data?.content ?? [], [cases.data]);

  // Names for the cases on screen only; the patient list itself is paged (ADR-029).
  const patients = usePatientLookup([
    ...recentCases,
    ...(browsedCases.data?.content ?? []),
    ...(pickedCase ? [pickedCase] : []),
  ].map((clinicalCase) => clinicalCase.patientId));
  const patientById = patients.byId;

  // Patient names live in the patient service, so the text search narrows the page on screen.
  const visibleCases = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (browsedCases.data?.content ?? []).filter((clinicalCase) => {
      const patient = patientById.get(clinicalCase.patientId);
      return !normalized || [patient?.fullName, patient?.preferredName, clinicalCase.presentingConcern]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [browsedCases.data, patientById, query]);

  // A picked case that is on neither loaded page (an older case after a status change, say) is read on its own.
  const listedCase = pickedCase
    ? [...recentCases, ...(browsedCases.data?.content ?? [])].find((clinicalCase) => clinicalCase.id === pickedCase.id)
    : undefined;
  const pickedCaseDetail = useSWR<ClinicalCase>(
    pickedCase && !listedCase ? `/api/clinical-cases/${pickedCase.id}` : null,
    swrFetcher
  );
  const selectedCase = pickedCase
    ? listedCase ?? pickedCaseDetail.data ?? pickedCase
    : recentCases[0];

  const sessionPageNumber = sessionPage.caseId === selectedCase?.id ? sessionPage.number : 0;
  const carePlan = useSWR<CarePlan>(
    selectedCase ? `/api/clinical-cases/${selectedCase.id}/care-plan` : null,
    swrFetcher,
    { shouldRetryOnError: false }
  );
  const sessions = useSWR<Page<SessionRecord>>(
    selectedCase
      ? listPath(`/api/clinical-cases/${selectedCase.id}/session-records`, {
        page: sessionPageNumber,
        size: SESSION_PAGE_SIZE,
      })
      : null,
    swrFetcher
  );

  const isLoading = cases.isLoading || patients.isLoading || profile.isLoading;
  const error = cases.error ?? patients.error ?? profile.error;

  async function refreshCases() {
    await Promise.all([cases.mutate(), browsedCases.mutate(), pickedCaseDetail.mutate()]);
  }

  async function createCase(values: ClinicalCaseFormValues) {
    const created = await apiFetch<ClinicalCase>("/api/clinical-cases", {
      method: "POST",
      body: values,
    });
    toast.success("Clinical case created");
    setPickedCase(created);
    setCreateCaseOpen(false);
    await refreshCases();
  }

  async function changeStatus(status: ClinicalCaseStatus) {
    if (!selectedCase) return;
    let updated: ClinicalCase;
    try {
      updated = await apiFetch<ClinicalCase>(`/api/clinical-cases/${selectedCase.id}/status`, {
        method: "PATCH",
        body: { status },
        expectedVersion: selectedCase.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      toast.error(`${STALE_VERSION_MESSAGE} Check the latest case status and try again.`);
      await refreshCases();
      return;
    }
    toast.success("Case status updated");
    // Keeps the workspace on this case even if the new status moves it off the loaded pages.
    setPickedCase(updated);
    await refreshCases();
  }

  function openCarePlan() {
    setCarePlanBase(carePlan.data ?? null);
    setCarePlanConflict(false);
    setCarePlanOpen(true);
  }

  // The first save creates the plan; later saves replace the version the form was built from.
  async function saveCarePlan(values: CarePlanFormValues) {
    if (!selectedCase) return;
    try {
      await apiFetch<CarePlan>(`/api/clinical-cases/${selectedCase.id}/care-plan`, {
        method: "PUT",
        body: values,
        expectedVersion: carePlanBase ? carePlanBase.version : null,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      setCarePlanConflict(true);
      return;
    }
    toast.success("Care plan saved");
    setCarePlanOpen(false);
    await carePlan.mutate();
  }

  async function reloadCarePlan() {
    setCarePlanBase((await carePlan.mutate()) ?? null);
    setCarePlanConflict(false);
  }

  async function createSession(values: SessionRecordFormValues) {
    if (!selectedCase) return;
    await apiFetch<SessionRecord>(
      `/api/clinical-cases/${selectedCase.id}/session-records`,
      {
        method: "POST",
        body: toCreateSessionPayload(values),
      }
    );
    toast.success("Session record created");
    setNewSessionOpen(false);
    await sessions.mutate();
  }

  // `editingSession` is the snapshot the form opened with, so its version is the one the edit is based on.
  async function updateSession(values: SessionRecordFormValues) {
    if (!editingSession || !selectedCase) return;
    try {
      await apiFetch<SessionRecord>(`/api/session-records/${editingSession.id}`, {
        method: "PATCH",
        body: {
          clinicalCaseId: editingSession.clinicalCaseId ?? selectedCase.id,
          ...toUpdateSessionPayload(values),
        },
        expectedVersion: editingSession.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      setSessionConflict(true);
      return;
    }
    toast.success("Session record updated");
    closeSessionEditor();
    await sessions.mutate();
  }

  async function reloadEditedSession() {
    const latest = (await sessions.mutate())?.content.find((record) => record.id === editingSession?.id);
    setEditingSession(latest ?? null);
    setSessionConflict(false);
  }

  function closeSessionEditor() {
    setEditingSession(null);
    setSessionConflict(false);
  }

  // Signs the revision shown in the confirmation; a newer revision is never signed in its place.
  async function signSession() {
    if (!signingSession) return;
    try {
      await apiFetch<SessionRecord>(`/api/session-records/${signingSession.id}/sign`, {
        method: "POST",
        expectedVersion: signingSession.version,
      });
      toast.success("Session note signed");
    } catch (signFailure) {
      toast.error(
        isStaleVersion(signFailure)
          ? "The note changed after you opened it, so it was not signed. Review the latest version before signing."
          : signFailure instanceof ApiClientError
            ? signFailure.message
            : "The session note could not be signed"
      );
    }
    setSigningSession(null);
    await sessions.mutate();
  }

  function signerName(record: SessionRecord) {
    return record.signedBy && record.signedBy === currentUser.data?.id
      ? currentUser.data.fullName
      : undefined;
  }

  return (
    <>
      <SectionHeader
        title="Clinical"
        actions={
          <Button
            disabled={!patientCount.data?.page.totalElements}
            onClick={() => setCreateCaseOpen(true)}
          >
            New clinical case
          </Button>
        }
      />

      {error ? (
        <InlineError
          message="Some clinical details couldn't be loaded."
          onRetry={() => { void cases.mutate(); void patients.mutate(); void profile.mutate(); }}
        />
      ) : null}

      {isLoading && !error ? (
        <RowsSkeleton />
      ) : selectedCase ? (
        <div className="flex flex-col gap-6">
          <CaseWorkspaceToolbar
            cases={recentCases}
            totalCases={cases.data?.page.totalElements ?? recentCases.length}
            patientById={patientById}
            selectedCase={selectedCase}
            onBrowseCases={() => setCaseBrowserOpen(true)}
            onSelectCase={setPickedCase}
          />
          <CaseDetail
            carePlan={carePlan.data}
            carePlanError={carePlan.error}
            clinicalCase={selectedCase}
            defaultDuration={profile.data?.defaultSessionDurationMinutes}
            isCarePlanLoading={carePlan.isLoading}
            isSessionsLoading={sessions.isLoading}
            isSessionsValidating={sessions.isValidating}
            patient={patientById.get(selectedCase.patientId)}
            sessions={sessions.data}
            sessionsError={sessions.error}
            onRetryCarePlan={() => carePlan.mutate()}
            onRetrySessions={() => sessions.mutate()}
            onSessionPageChange={(number) => setSessionPage({ caseId: selectedCase.id, number })}
            onChangeStatus={changeStatus}
            onCreateSession={() => setNewSessionOpen(true)}
            onEditCarePlan={openCarePlan}
            onEditSession={setEditingSession}
            onSignSession={setSigningSession}
            onViewSession={setViewingSession}
            signerName={signerName}
            onViewAllGoals={() => setGoalsOpen(true)}
          />
        </div>
      ) : cases.data ? (
        <EmptyLine>No clinical cases yet. Create one from an existing patient to begin the clinical record.</EmptyLine>
      ) : null}

      <Sheet open={caseBrowserOpen} onOpenChange={setCaseBrowserOpen}>
        <SheetContent side="right" className="sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Browse clinical cases</SheetTitle>
            <SheetDescription>
              Search open and historical cases, then choose the record to work with.
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-8 pb-8">
            <label className="relative">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search this page by patient or concern" className="pl-9" />
              <span className="sr-only">Search clinical cases on this page</span>
            </label>
            <Select
              value={statusFilter}
              onValueChange={(value) => {
                setStatusFilter(value as ClinicalCaseStatus | "ALL");
                setBrowsePage(0);
              }}
            >
              <SelectTrigger aria-label="Filter clinical cases by status" className="w-full">
                <SelectValue>{statusFilter === "ALL" ? "All case statuses" : formatEnum(statusFilter)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All case statuses</SelectItem>
                {caseStatuses.map((status) => <SelectItem key={status} value={status}>{formatEnum(status)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
              {visibleCases.length} shown
              {browsedCases.data ? ` of ${browsedCases.data.page.totalElements}` : ""}
            </p>
            {browsedCases.error ? (
              <InlineError message="Cases couldn't be loaded." onRetry={() => browsedCases.mutate()} />
            ) : browsedCases.isLoading ? (
              <RowsSkeleton />
            ) : visibleCases.length === 0 ? (
              <EmptyLine>
                {query.trim() ? "No cases on this page match your search." : "No clinical cases match this view."}
              </EmptyLine>
            ) : (
              <div className="border-t border-border">
                {visibleCases.map((clinicalCase) => (
                  <button
                    key={clinicalCase.id}
                    type="button"
                    onClick={() => {
                      setPickedCase(clinicalCase);
                      setCaseBrowserOpen(false);
                    }}
                    aria-pressed={selectedCase?.id === clinicalCase.id}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 border-b border-border px-3 py-3 text-left transition-colors duration-150 ease-out last:border-b-0 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      selectedCase?.id === clinicalCase.id && "bg-muted hover:bg-muted"
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{patientName(patientById.get(clinicalCase.patientId))}</span>
                      <span className="block text-[0.8125rem] text-muted-foreground">{clinicalCase.presentingConcern}</span>
                    </span>
                    {clinicalCase.status !== "ACTIVE" ? <StatusBadge status={clinicalCase.status} /> : null}
                  </button>
                ))}
              </div>
            )}
            <ListPager
              page={browsedCases.data?.page}
              noun="cases"
              onPageChange={setBrowsePage}
              disabled={browsedCases.isValidating}
            />
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={createCaseOpen} onOpenChange={setCreateCaseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create clinical case</DialogTitle>
            <DialogDescription>
              Start a clinical record for an existing patient.
            </DialogDescription>
          </DialogHeader>
          <ClinicalCaseForm onSubmit={createCase} />
        </DialogContent>
      </Dialog>

      <Dialog open={carePlanOpen} onOpenChange={setCarePlanOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Care plan</DialogTitle>
            <DialogDescription>
              Maintain focus, review cadence, and measurable goals for this case.
            </DialogDescription>
          </DialogHeader>
          {carePlanConflict ? <StaleVersionAlert onReload={reloadCarePlan} /> : null}
          <CarePlanForm
            key={carePlanBase?.version ?? "new"}
            carePlan={carePlanBase ?? undefined}
            onSubmit={saveCarePlan}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={goalsOpen} onOpenChange={setGoalsOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Care-plan objectives</DialogTitle>
            <DialogDescription>
              Review every objective and its current progress for this care plan.
            </DialogDescription>
          </DialogHeader>
          {carePlan.data ? <CarePlanGoalsDialog carePlan={carePlan.data} /> : null}
        </DialogContent>
      </Dialog>

      <Dialog open={newSessionOpen} onOpenChange={setNewSessionOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>New session record</DialogTitle>
            <DialogDescription>
              Add a manual record to the selected clinical case.
            </DialogDescription>
          </DialogHeader>
          <SessionRecordForm
            defaultDuration={profile.data?.defaultSessionDurationMinutes}
            submitLabel="Create session record"
            onSubmit={createSession}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editingSession}
        onOpenChange={(open) => !open && closeSessionEditor()}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit session record</DialogTitle>
            <DialogDescription>
              Complete notes and attendance for this session. Sign the note from the record menu once the
              draft is final.
            </DialogDescription>
          </DialogHeader>
          {sessionConflict ? <StaleVersionAlert onReload={reloadEditedSession} /> : null}
          {editingSession ? (
            <SessionRecordForm
              key={editingSession.version}
              includeNoteStatus
              record={editingSession}
              submitLabel="Save session record"
              onSubmit={updateSession}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!signingSession}
        onOpenChange={(open) => !open && setSigningSession(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Sign session note?</DialogTitle>
            <DialogDescription>
              Signed notes can&apos;t be edited or returned to draft. Check the note before signing.
            </DialogDescription>
          </DialogHeader>
          {signingSession ? (
            <SignSessionNoteConfirmation record={signingSession} onConfirm={signSession} />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!viewingSession}
        onOpenChange={(open) => !open && setViewingSession(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Session note</DialogTitle>
            <DialogDescription>
              This note is signed and read-only.
            </DialogDescription>
          </DialogHeader>
          {viewingSession ? (
            <SessionNoteDetails record={viewingSession} signerName={signerName(viewingSession)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CaseWorkspaceToolbar({
  cases,
  totalCases,
  patientById,
  selectedCase,
  onBrowseCases,
  onSelectCase,
}: {
  cases: ClinicalCase[];
  totalCases: number;
  patientById: Map<string, Patient>;
  selectedCase: ClinicalCase;
  onBrowseCases: () => void;
  onSelectCase: (clinicalCase: ClinicalCase) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              className="w-full justify-between sm:w-80"
              aria-label="Selected clinical case"
            />
          }
        >
          <span className="truncate">{patientName(patientById.get(selectedCase.patientId))}</span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
          <DropdownMenuLabel>
            {totalCases > cases.length ? "Recently opened cases" : "Select clinical case"}
          </DropdownMenuLabel>
          <DropdownMenuGroup>
            {cases.map((clinicalCase) => (
              <DropdownMenuItem
                key={clinicalCase.id}
                onClick={() => onSelectCase(clinicalCase)}
                className="flex items-center justify-between gap-3"
              >
                <span className="truncate">
                  {patientName(patientById.get(clinicalCase.patientId))}
                </span>
                {clinicalCase.status !== "ACTIVE" ? <StatusBadge status={clinicalCase.status} /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          {totalCases > cases.length ? (
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={onBrowseCases}>Browse all {totalCases} cases</DropdownMenuItem>
            </DropdownMenuGroup>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button variant="outline" onClick={onBrowseCases}>Browse cases</Button>
      <p className="ml-1 text-[0.8125rem] text-muted-foreground tabular-nums">
        {totalCases} {totalCases === 1 ? "case" : "cases"}
      </p>
    </div>
  );
}

function CaseDetail({
  carePlan,
  carePlanError,
  clinicalCase,
  defaultDuration,
  isCarePlanLoading,
  isSessionsLoading,
  isSessionsValidating,
  patient,
  sessions,
  sessionsError,
  onRetryCarePlan,
  onRetrySessions,
  onSessionPageChange,
  onChangeStatus,
  onCreateSession,
  onEditCarePlan,
  onEditSession,
  onSignSession,
  onViewSession,
  signerName,
  onViewAllGoals,
}: {
  carePlan?: CarePlan;
  carePlanError?: Error;
  clinicalCase: ClinicalCase;
  defaultDuration?: number;
  isCarePlanLoading: boolean;
  isSessionsLoading: boolean;
  isSessionsValidating: boolean;
  patient?: Patient;
  sessions?: Page<SessionRecord>;
  sessionsError?: Error;
  onRetryCarePlan: () => void;
  onRetrySessions: () => void;
  onSessionPageChange: (number: number) => void;
  onChangeStatus: (status: ClinicalCaseStatus) => Promise<void>;
  onCreateSession: () => void;
  onEditCarePlan: () => void;
  onEditSession: (record: SessionRecord) => void;
  onSignSession: (record: SessionRecord) => void;
  onViewSession: (record: SessionRecord) => void;
  signerName: (record: SessionRecord) => string | undefined;
  onViewAllGoals: () => void;
}) {
  const [activeTab, setActiveTab] = useState("sessions");
  // The clinical service already returns the latest session first.
  const orderedSessions = sessions?.content ?? [];
  const carePlanState = carePlanError && !isNotFound(carePlanError) ? (
    <InlineError message="The care plan couldn't be loaded." onRetry={onRetryCarePlan} />
  ) : isCarePlanLoading ? (
    <RowsSkeleton rows={2} />
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid rounded-xl border border-border lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4 p-5 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 className="break-words text-lg leading-snug font-semibold">{patient?.fullName ?? "Patient"}</h2>
              <p className="text-[0.8125rem] text-muted-foreground tabular-nums">{patientContext(patient)}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Select value={clinicalCase.status} onValueChange={(value) => onChangeStatus(value as ClinicalCaseStatus)}>
                <SelectTrigger aria-label="Change clinical case status" className="w-36">
                  <SelectValue>{formatEnum(clinicalCase.status)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {caseStatuses.map((status) => <SelectItem key={status} value={status}>{formatEnum(status)}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                render={<Link href={`/dashboard/patients/${clinicalCase.patientId}/clinical-history`} />}
                nativeButton={false}
              >
                Patient history
              </Button>
            </div>
          </div>
          <p className="max-w-[75ch] break-words">{clinicalCase.presentingConcern}</p>
          <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
            Opened {formatDate(clinicalCase.openedAt)} · {defaultDuration ?? 50} min sessions by default
          </p>
        </div>

        <section aria-label="Current care plan" className="flex min-w-0 flex-col gap-2 border-t border-border p-5 sm:px-6 lg:border-t-0 lg:border-l">
          <div className="flex min-h-8 items-center justify-between gap-4">
            <h3 className="type-section-title">Care plan</h3>
            {carePlan ? (
              <Button variant="ghost" size="sm" className="-mr-3" onClick={() => setActiveTab("care-plan")}>View plan</Button>
            ) : !carePlanState ? (
              <Button variant="outline" size="sm" onClick={onEditCarePlan}>Create</Button>
            ) : null}
          </div>
          {carePlanState ?? (carePlan ? (
            <>
              <p className="line-clamp-3 break-words">{carePlan.therapeuticFocus}</p>
              <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
                Review {formatDate(carePlan.reviewDate)} · {completedGoals(carePlan)} of {carePlan.goals.length} objectives complete
              </p>
            </>
          ) : (
            <p className="text-[0.8125rem] text-muted-foreground">No care plan yet.</p>
          ))}
        </section>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-5">
        <TabsList variant="line" className="h-auto w-full justify-start gap-6 border-b border-border p-0 pb-1">
          <TabsTrigger value="overview" className="flex-none px-0 py-1.5">Overview</TabsTrigger>
          <TabsTrigger value="sessions" className="flex-none px-0 py-1.5">Session records</TabsTrigger>
          <TabsTrigger value="care-plan" className="flex-none px-0 py-1.5">Care plan</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="text-[0.9375rem]">
          <Section title="Case overview">
            <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <Detail label="Case status">{formatEnum(clinicalCase.status)}</Detail>
              <Detail label="Opened">{formatDate(clinicalCase.openedAt)}</Detail>
              <Detail label="Session records">{sessions?.page.totalElements ?? "–"}</Detail>
              <Detail label="Care plan">{carePlanState ? "–" : carePlan ? "In place" : "Not created"}</Detail>
            </dl>
          </Section>
        </TabsContent>

        <TabsContent value="sessions" className="text-[0.9375rem]">
          <Section
            title="Session records"
            count={sessions?.page.totalElements}
            actions={<Button variant="outline" onClick={onCreateSession}>New record</Button>}
          >
            <div className="session-record-list">
              {sessionsError ? (
                <InlineError message="Session records couldn't be loaded." onRetry={onRetrySessions} />
              ) : isSessionsLoading ? (
                <RowsSkeleton />
              ) : orderedSessions.length === 0 ? (
                <EmptyLine>No session records yet.</EmptyLine>
              ) : (
                <div className="border-t border-border">
                  <div className="session-record-columns h-9 border-b border-border text-[0.8125rem] font-medium text-muted-foreground">
                    <span>Session</span>
                    <span>Summary</span>
                    <span>Attendance</span>
                    <span>Note</span>
                    <span className="sr-only">Actions</span>
                  </div>
                  {orderedSessions.map((record) => (
                    <SessionRecordRow
                      key={record.id}
                      record={record}
                      signerName={signerName(record)}
                      onEdit={() => onEditSession(record)}
                      onSign={() => onSignSession(record)}
                      onView={() => onViewSession(record)}
                    />
                  ))}
                  <ListPager
                    page={sessions?.page}
                    noun="session records"
                    onPageChange={onSessionPageChange}
                    disabled={isSessionsValidating}
                  />
                </div>
              )}
            </div>
          </Section>
        </TabsContent>

        <TabsContent value="care-plan" className="text-[0.9375rem]">
          <Section
            title="Care plan"
            actions={carePlanState ? null : (
              <Button variant="outline" onClick={onEditCarePlan}>{carePlan ? "Edit plan" : "Create plan"}</Button>
            )}
          >
            {carePlanState ?? (carePlan ? (
              <CarePlanSummary carePlan={carePlan} onViewAllGoals={onViewAllGoals} />
            ) : (
              <EmptyLine>No care plan yet.</EmptyLine>
            ))}
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SessionRecordRow({
  record,
  signerName,
  onEdit,
  onSign,
  onView,
}: {
  record: SessionRecord;
  signerName?: string;
  onEdit: () => void;
  onSign: () => void;
  onView: () => void;
}) {
  return (
    <div className="session-record-row grid items-start gap-x-4 gap-y-1 border-b border-border py-3 last:border-b-0">
      <div className="session-record-date tabular-nums">
        <p className="font-medium">{formatDate(record.sessionDate)}</p>
        <p className="text-[0.8125rem] text-muted-foreground">
          {sessionTime(record.sessionDate)} · {formatEnum(record.modality)}
        </p>
      </div>
      <div className="session-record-summary min-w-0">
        <p className="max-w-[75ch] break-words">
          {record.summary ?? <span className="text-muted-foreground">No summary yet.</span>}
        </p>
        <SignatureLine record={record} signerName={signerName} />
      </div>
      <div className="session-record-attendance">
        <StatusText status={record.attendanceStatus} normal="ATTENDED" />
      </div>
      <div className="session-record-note">
        <StatusText status={record.noteStatus} normal="SIGNED" />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="session-record-actions" />}>
          <MoreHorizontalIcon />
          <span className="sr-only">Session record actions</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Session record</DropdownMenuLabel>
            {record.noteStatus === "SIGNED" ? (
              <DropdownMenuItem onClick={onView}>View note</DropdownMenuItem>
            ) : (
              <>
                <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
                {isSignable(record) ? (
                  <DropdownMenuItem onClick={onSign}>Sign note</DropdownMenuItem>
                ) : null}
              </>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function CarePlanSummary({ carePlan, onViewAllGoals }: { carePlan: CarePlan; onViewAllGoals: () => void }) {
  return (
    <div className="flex flex-col gap-6 border-t border-border pt-4">
      <dl className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem_10rem]">
        <Detail label="Therapeutic focus"><span className="block max-w-[75ch] font-normal">{carePlan.therapeuticFocus}</span></Detail>
        <Detail label="Frequency">{carePlan.plannedFrequency}</Detail>
        <Detail label="Next review">{formatDate(carePlan.reviewDate)}</Detail>
      </dl>
      <div>
        <h3 className="border-b border-border pb-1.5 text-[0.8125rem] font-medium text-muted-foreground">Objectives</h3>
        <div className="care-plan-preview">
          {carePlan.goals.map((goal) => <GoalRow key={goal.id} goal={goal} />)}
        </div>
        {carePlan.goals.length > 1 ? (
          <Button variant="ghost" size="sm" className="-ml-3 mt-2" onClick={onViewAllGoals}>
            View all {carePlan.goals.length} objectives
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function CarePlanGoalsDialog({ carePlan }: { carePlan: CarePlan }) {
  return (
    <div className="flex max-h-[55dvh] flex-col overflow-y-auto">
      {carePlan.goals.map((goal) => <GoalRow key={goal.id} goal={goal} />)}
    </div>
  );
}

function GoalRow({ goal }: { goal: CareGoal }) {
  return (
    <div className="care-plan-goal border-b border-border py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-medium">{goal.description}</p>
          <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
            {goal.targetDate ? `Target ${formatDate(goal.targetDate)}` : "No target date"} · {goal.progressPercentage}% complete
          </p>
        </div>
        <StatusBadge status={goal.status} />
      </div>
      <Progress className="mt-2" value={goal.progressPercentage} aria-label={goal.description} />
    </div>
  );
}

function completedGoals(carePlan: CarePlan) {
  return carePlan.goals.filter((goal) => goal.progressPercentage >= 100).length;
}

function patientContext(patient?: Patient) {
  if (!patient) return "Patient details are unavailable.";
  const details = [patient.birthDate ? `${formatDate(patient.birthDate)} · ${ageFromDate(patient.birthDate)} years` : null, `Patient since ${formatDate(patient.createdAt)}`]
    .filter(Boolean);
  return details.join(" · ");
}

function ageFromDate(value: string) {
  const birthDate = new Date(value);
  const now = new Date();
  let age = now.getFullYear() - birthDate.getFullYear();
  const hasHadBirthday = now.getMonth() > birthDate.getMonth() || (now.getMonth() === birthDate.getMonth() && now.getDate() >= birthDate.getDate());
  if (!hasHadBirthday) age -= 1;
  return age;
}

function isNotFound(error: Error) {
  return error instanceof ApiClientError && error.status === 404;
}

function toCreateSessionPayload(values: SessionRecordFormValues) {
  return {
    sessionDate: values.sessionDate,
    modality: values.modality,
    durationMinutes: values.durationMinutes,
    attendanceStatus: values.attendanceStatus,
    summary: values.summary,
    focusAreas: values.focusAreas,
    interventions: values.interventions,
    homework: values.homework,
    nextSteps: values.nextSteps,
  };
}

function toUpdateSessionPayload(values: SessionRecordFormValues) {
  return {
    sessionDate: values.sessionDate,
    modality: values.modality,
    durationMinutes: values.durationMinutes,
    attendanceStatus: values.attendanceStatus,
    noteStatus: values.noteStatus,
    summary: values.summary,
    focusAreas: values.focusAreas,
    interventions: values.interventions,
    homework: values.homework,
    nextSteps: values.nextSteps,
  };
}
