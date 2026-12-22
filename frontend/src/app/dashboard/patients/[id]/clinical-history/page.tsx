"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { EmptyLine, InlineError, RowsSkeleton, Section } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { SignatureLine } from "@/components/session-note-signature";
import { StatusBadge, StatusText } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { swrFetcher } from "@/lib/api-client";
import { sessionTime } from "@/lib/dashboard-insights";
import { formatDate, formatEnum } from "@/lib/format";
import type { CarePlan, ClinicalCase, Patient, PatientClinicalHistory, SessionRecord } from "@/lib/types";

export default function PatientClinicalHistoryPage() {
  const params = useParams<{ id: string }>();
  const patientId = params.id;
  const patient = useSWR<Patient>(`/api/patients/${patientId}`, swrFetcher);
  const history = useSWR<PatientClinicalHistory>(
    `/api/patients/${patientId}/clinical-history`,
    swrFetcher
  );

  return (
    <>
      <SectionHeader
        title="Clinical history"
        description={patient.data?.fullName}
        actions={
          <>
            <Button variant="outline" render={<Link href="/dashboard/patients" />} nativeButton={false}>
              All patients
            </Button>
            <Button variant="outline" render={<Link href="/dashboard/clinical" />} nativeButton={false}>
              Open clinical workspace
            </Button>
          </>
        }
      />

      {history.error || patient.error ? (
        <InlineError
          message="This patient's history couldn't be loaded."
          onRetry={() => { void patient.mutate(); void history.mutate(); }}
        />
      ) : null}
      {history.data ? (
        <History history={history.data} />
      ) : history.error ? null : (
        <RowsSkeleton />
      )}
    </>
  );
}

function History({ history }: { history: PatientClinicalHistory }) {
  const records = [...history.sessionRecords].sort(
    (a, b) => new Date(b.sessionDate).getTime() - new Date(a.sessionDate).getTime()
  );

  return (
    <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-x-10 2xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex min-w-0 flex-col gap-8">
        <Section title="Cases" count={history.cases.length}>
          {history.cases.length === 0 ? (
            <EmptyLine>No clinical case yet.</EmptyLine>
          ) : (
            <div className="border-t border-border">
              {history.cases.map((clinicalCase) => <CaseRow key={clinicalCase.id} clinicalCase={clinicalCase} />)}
            </div>
          )}
        </Section>

        <Section title="Session records" count={records.length}>
          {records.length === 0 ? (
            <EmptyLine>No session records yet.</EmptyLine>
          ) : (
            <div className="border-t border-border">
              {records.map((record) => <SessionHistoryRow key={record.id} record={record} />)}
            </div>
          )}
        </Section>
      </div>

      <Section title="Care plans" count={history.carePlans.length}>
        {history.carePlans.length === 0 ? (
          <EmptyLine>No care plan yet.</EmptyLine>
        ) : (
          <div className="border-t border-border">
            {history.carePlans.map((plan) => <CarePlanRow key={plan.id} carePlan={plan} />)}
          </div>
        )}
      </Section>
    </div>
  );
}

function CaseRow({ clinicalCase }: { clinicalCase: ClinicalCase }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="max-w-[75ch] break-words">{clinicalCase.presentingConcern}</p>
        <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
          Opened {formatDate(clinicalCase.openedAt)}
          {clinicalCase.closedAt ? ` · Closed ${formatDate(clinicalCase.closedAt)}` : ""}
        </p>
      </div>
      <StatusText status={clinicalCase.status} normal="ACTIVE" />
    </div>
  );
}

function SessionHistoryRow({ record }: { record: SessionRecord }) {
  return (
    <div className="grid gap-x-4 gap-y-1 border-b border-border py-3 last:border-b-0 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
      <div className="tabular-nums">
        <p className="font-medium">{formatDate(record.sessionDate)}</p>
        <p className="text-[0.8125rem] text-muted-foreground">{sessionTime(record.sessionDate)}</p>
      </div>
      <div className="min-w-0">
        <p className="max-w-[75ch] break-words">
          {record.summary ?? <span className="text-muted-foreground">No summary yet.</span>}
        </p>
        <p className="text-[0.8125rem] text-muted-foreground">
          {formatEnum(record.modality)} · {record.durationMinutes} min
        </p>
        <SignatureLine record={record} />
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {record.attendanceStatus !== "ATTENDED" ? <StatusBadge status={record.attendanceStatus} /> : null}
        {record.noteStatus !== "SIGNED" ? <StatusBadge status={record.noteStatus} /> : null}
      </div>
    </div>
  );
}

function CarePlanRow({ carePlan }: { carePlan: CarePlan }) {
  return (
    <div className="flex flex-col gap-3 border-b border-border py-3 last:border-b-0">
      <div>
        <p className="break-words">{carePlan.therapeuticFocus}</p>
        <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
          {carePlan.plannedFrequency} · Review {formatDate(carePlan.reviewDate)}
        </p>
      </div>
      {carePlan.goals.map((goal) => (
        <div key={goal.id} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
            <p className="min-w-0 break-words">{goal.description}</p>
            <span className="text-muted-foreground tabular-nums">{goal.progressPercentage}%</span>
          </div>
          <Progress value={goal.progressPercentage} aria-label={goal.description} />
        </div>
      ))}
    </div>
  );
}
