"use client";

import { useDeferredValue, useState } from "react";
import useSWR from "swr";
import { MoreHorizontalIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { ListPager } from "@/components/list-pager";
import { PatientForm, type PatientFormValues } from "@/components/patient-form";
import { EmptyLine, InlineError, RowsSkeleton } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { STALE_VERSION_MESSAGE, StaleVersionAlert } from "@/components/stale-version-alert";
import { StatusBadge, StatusText } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch, isStaleVersion, referenceDataOptions, swrFetcher } from "@/lib/api-client";
import { listPath } from "@/lib/list-path";
import { PATIENT_COUNT_PATH } from "@/lib/patient-lookup";
import Link from "next/link";
import type { Page, Patient, PatientStatus } from "@/lib/types";
import { formatDate, formatEnum } from "@/lib/format";
import { toPatientPayload } from "@/components/patient-form";

const PAGE_SIZE = 20;

export default function PatientsPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [editConflict, setEditConflict] = useState(false);
  const [archiving, setArchiving] = useState<Patient | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<PatientStatus | "ALL">("ALL");
  const [pageNumber, setPageNumber] = useState(0);
  const deferredQuery = useDeferredValue(query);
  // The service searches names and email, filters by status and pages the registry by name (ADR-029).
  const { data, error, isValidating, mutate } = useSWR<Page<Patient>>(listPath("/api/patients", {
    q: deferredQuery.trim() || undefined,
    status: status === "ALL" ? undefined : status,
    page: pageNumber,
    size: PAGE_SIZE,
  }), swrFetcher, { keepPreviousData: true });
  const visiblePatients = data?.content ?? [];
  const isFiltered = !!deferredQuery.trim() || status !== "ALL";
  const patientCount = useSWR<Page<Patient>>(PATIENT_COUNT_PATH, swrFetcher, referenceDataOptions);
  const totalPatients = patientCount.data?.page.totalElements;

  async function createPatient(values: PatientFormValues) {
    const created = await apiFetch<Patient>("/api/patients", {
      method: "POST",
      body: toPatientPayload(values),
    });
    toast.success("Patient created");
    setCreateOpen(false);
    // The registry pages by name, so the new patient may sort onto a later page; search for it instead.
    setQuery(created.fullName);
    setPageNumber(0);
    await Promise.all([mutate(), patientCount.mutate()]);
  }

  // `editing` is the snapshot the form opened with, so its version is the one the edit is based on.
  async function updatePatient(values: PatientFormValues) {
    if (!editing) return;
    try {
      await apiFetch<Patient>(`/api/patients/${editing.id}`, {
        method: "PUT",
        body: toPatientPayload(values, false),
        expectedVersion: editing.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      setEditConflict(true);
      return;
    }
    toast.success("Patient updated");
    closeEditor();
    await mutate();
  }

  async function reloadEditedPatient() {
    if (!editing) return;
    const latest = await apiFetch<Patient>(`/api/patients/${editing.id}`);
    setEditing(latest);
    setEditConflict(false);
    await mutate();
  }

  function closeEditor() {
    setEditing(null);
    setEditConflict(false);
  }

  async function changeStatus(patient: Patient, status: PatientStatus) {
    try {
      await apiFetch<Patient>(`/api/patients/${patient.id}/status`, {
        method: "PATCH",
        body: { status },
        expectedVersion: patient.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      toast.error(`${STALE_VERSION_MESSAGE} Check the latest details and try again.`);
      await mutate();
      return;
    }
    toast.success("Patient status updated");
    await mutate();
  }

  return (
    <>
      <SectionHeader
        title="Patients"
        description={totalPatients === undefined ? undefined : `${totalPatients} ${totalPatients === 1 ? "patient" : "patients"}`}
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger render={<Button />}>
              New patient
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create patient</DialogTitle>
                <DialogDescription>
                  Add the details you need to support this person’s care.
                </DialogDescription>
              </DialogHeader>
              <PatientForm submitLabel="Create patient" onSubmit={createPatient} />
            </DialogContent>
          </Dialog>
        }
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative sm:w-80">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => { setQuery(event.target.value); setPageNumber(0); }} placeholder="Search patients" className="pl-9" />
            <span className="sr-only">Search patients</span>
          </label>
          <Select value={status} onValueChange={(value) => { setStatus(value as PatientStatus | "ALL"); setPageNumber(0); }}>
            <SelectTrigger aria-label="Filter patients by status" className="w-full sm:w-44"><SelectValue>{status === "ALL" ? "All statuses" : formatEnum(status)}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="INACTIVE">Inactive</SelectItem>
              <SelectItem value="ARCHIVED">Archived</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {error ? <InlineError message="Patients couldn't be loaded." onRetry={() => mutate()} /> : null}
        {!data ? (
          error ? null : <RowsSkeleton />
        ) : visiblePatients.length === 0 ? (
          <EmptyLine>{isFiltered ? "No patients match these filters." : "No patients yet."}</EmptyLine>
        ) : (
          <PatientTable
            patients={visiblePatients}
            onArchive={setArchiving}
            onChangeStatus={changeStatus}
            onEdit={setEditing}
          />
        )}
        <ListPager page={data?.page} noun="patients" onPageChange={setPageNumber} disabled={isValidating} />
      </div>

      <Sheet open={!!editing} onOpenChange={(open) => !open && closeEditor()}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Edit patient</SheetTitle>
            <SheetDescription>
              Email cannot be changed after a patient is created.
            </SheetDescription>
          </SheetHeader>
          {editing ? (
            <div className="px-4">
              {editConflict ? <StaleVersionAlert onReload={reloadEditedPatient} /> : null}
              <PatientForm
                key={editing.version}
                patient={editing}
                submitLabel="Save changes"
                onSubmit={updatePatient}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={!!archiving} onOpenChange={(open) => !open && setArchiving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archive patient?</DialogTitle>
            <DialogDescription>
              {archiving?.fullName} will be removed from active workflows. The clinical record is preserved.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setArchiving(null)}>Keep active</Button>
            <Button variant="destructive" onClick={async () => {
              if (!archiving) return;
              await changeStatus(archiving, "ARCHIVED");
              setArchiving(null);
            }}>Archive patient</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// One table at every width: below md the contact folds under the name, with a badge for anything unusual.
function PatientTable({
  patients,
  onArchive,
  onChangeStatus,
  onEdit,
}: {
  patients: Patient[];
  onArchive: (patient: Patient) => void;
  onChangeStatus: (patient: Patient, status: PatientStatus) => Promise<void>;
  onEdit: (patient: Patient) => void;
}) {
  return (
    <Table className="table-fixed">
      <TableHeader className="hidden md:table-header-group">
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead className="w-60">Consent</TableHead>
          <TableHead className="w-28">Status</TableHead>
          <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {patients.map((patient) => (
          <TableRow key={patient.id}>
            <TableCell className="break-words">
              <Link
                href={`/dashboard/patients/${patient.id}/clinical-history`}
                className="rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {patient.fullName}
              </Link>
              {patient.preferredName && patient.preferredName !== patient.fullName ? (
                <span className="block text-[0.8125rem] text-muted-foreground">Prefers {patient.preferredName}</span>
              ) : null}
              <div className="flex flex-col items-start gap-0.5 text-[0.8125rem] text-muted-foreground md:hidden">
                <PatientContact patient={patient} />
                {patient.consentStatus !== "GRANTED" ? (
                  <span className="flex items-center gap-2">Consent <StatusBadge status={patient.consentStatus} /></span>
                ) : null}
                {patient.status !== "ACTIVE" ? <StatusBadge status={patient.status} /> : null}
              </div>
            </TableCell>
            <TableCell className="hidden text-[0.8125rem] text-muted-foreground md:table-cell">
              <PatientContact patient={patient} />
            </TableCell>
            <TableCell className="hidden md:table-cell">
              <span className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground tabular-nums">
                <StatusText status={patient.consentStatus} normal="GRANTED" />
                {formatDate(patient.consentUpdatedAt)}
              </span>
            </TableCell>
            <TableCell className="hidden md:table-cell">
              <StatusText status={patient.status} normal="ACTIVE" />
            </TableCell>
            <TableCell className="w-12 text-right align-top md:align-middle">
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
                  <MoreHorizontalIcon />
                  <span className="sr-only">Patient actions</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Patient actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => onEdit(patient)}>Edit</DropdownMenuItem>
                    <DropdownMenuItem render={<Link href={`/dashboard/patients/${patient.id}/clinical-history`} />}>
                      Clinical history
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => onChangeStatus(patient, "ACTIVE")}>Mark active</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onChangeStatus(patient, "INACTIVE")}>Mark inactive</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => onArchive(patient)}>Archive</DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function PatientContact({ patient }: { patient: Patient }) {
  return (
    <>
      <span className="block break-words">{patient.email}</span>
      <span className="block tabular-nums">
        Prefers {patient.contactPreference === "SMS" ? "SMS" : formatEnum(patient.contactPreference).toLowerCase()}
        {patient.phone ? ` · ${patient.phone}` : ""}
      </span>
    </>
  );
}
