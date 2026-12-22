"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import useSWR, { type SWRResponse } from "swr";
import { SectionHeader } from "@/components/section-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { referenceDataOptions, swrFetcher } from "@/lib/api-client";
import {
  ATTENTION_LIMIT,
  ATTENTION_NOTIFICATION_STATUSES,
  CONSENT_FOLLOW_UP_STATUSES,
  deriveAttentionItems,
  groupSessionsByDay,
  longDate,
  nextSessionWhen,
  OPEN_APPOINTMENT_STATUSES,
  practiceCounts,
  sessionTime,
  startOfMonth,
  upcomingQueryStart,
  UPCOMING_WINDOW_MS,
  type AttentionItem,
  type PracticeCount,
} from "@/lib/dashboard-insights";
import { formatDateTime } from "@/lib/format";
import { listPath } from "@/lib/list-path";
import { PATIENT_COUNT_PATH, usePatientLookup } from "@/lib/patient-lookup";
import type { Appointment, AppointmentType, ClinicalCase, Notification, Page, Patient } from "@/lib/types";
import { cn } from "@/lib/utils";

const UPCOMING_LIMIT = 8;
const RECENT_MESSAGE_LIMIT = 3;
const CLOCK_TICK_MS = 60_000;
const SESSION_TYPE: Record<AppointmentType, string> = { IN_PERSON: "In person", ONLINE: "Online" };

export default function DashboardPage() {
  const [renderedAt] = useState(() => Date.now());
  const now = useClock(renderedAt);
  const upcomingFrom = upcomingQueryStart(renderedAt);
  // Patients are paged as well (ADR-029): two one-row pages count them, and one page lists consent follow-ups.
  const patientTotal = useSWR<Page<Patient>>(PATIENT_COUNT_PATH, swrFetcher, referenceDataOptions);
  const newPatients = useSWR<Page<Patient>>(listPath("/api/patients", {
    createdFrom: startOfMonth(renderedAt), size: 1,
  }), swrFetcher, referenceDataOptions);
  const consentPatients = useSWR<Page<Patient>>(listPath("/api/patients", {
    consent: CONSENT_FOLLOW_UP_STATUSES, size: ATTENTION_LIMIT,
  }), swrFetcher, referenceDataOptions);
  // Each paged request asks the server for exactly what one section shows, so nothing scales with history.
  const upcoming = useSWR<Page<Appointment>>(listPath("/api/appointments", {
    from: new Date(upcomingFrom).toISOString(), status: OPEN_APPOINTMENT_STATUSES, size: UPCOMING_LIMIT,
  }), swrFetcher);
  const upcomingThisWeek = useSWR<Page<Appointment>>(listPath("/api/appointments", {
    from: new Date(upcomingFrom).toISOString(), to: new Date(upcomingFrom + UPCOMING_WINDOW_MS).toISOString(),
    status: OPEN_APPOINTMENT_STATUSES, size: 1,
  }), swrFetcher);
  // One page of intake cases feeds both the attention list and the intake count.
  const intakeCases = useSWR<Page<ClinicalCase>>(listPath("/api/clinical-cases", {
    status: "INTAKE", size: ATTENTION_LIMIT,
  }), swrFetcher);
  const activeCases = useSWR<Page<ClinicalCase>>(listPath("/api/clinical-cases", { status: "ACTIVE", size: 1 }), swrFetcher);
  const recentMessages = useSWR<Page<Notification>>(listPath("/api/notifications", { size: RECENT_MESSAGE_LIMIT }), swrFetcher);
  // One page of messages needing attention feeds both the attention list and the message count.
  const attentionMessages = useSWR<Page<Notification>>(listPath("/api/notifications", {
    status: ATTENTION_NOTIFICATION_STATUSES, size: ATTENTION_LIMIT,
  }), swrFetcher);

  const upcomingAppointments = useMemo(() => upcoming.data?.content ?? [], [upcoming.data]);
  // Names for the sessions and intake cases on the page only.
  const patients = usePatientLookup([
    ...upcomingAppointments.map((appointment) => appointment.patientId),
    ...(intakeCases.data?.content ?? []).map((clinicalCase) => clinicalCase.patientId),
  ]);
  const patientById = patients.byId;

  const counts = practiceCounts({
    patients: total(patientTotal),
    newThisMonth: total(newPatients),
    upcomingThisWeek: total(upcomingThisWeek),
    activeCases: total(activeCases),
    intakeCases: total(intakeCases),
    attentionMessages: total(attentionMessages),
  });
  const countsLoading = [patientTotal, newPatients, upcomingThisWeek, activeCases, intakeCases, attentionMessages]
    .some(isPending);

  const attentionSources = [consentPatients, intakeCases, attentionMessages];
  const attentionItems = useMemo(
    () => deriveAttentionItems(
      consentPatients.data?.content ?? [],
      intakeCases.data?.content ?? [],
      attentionMessages.data?.content ?? [],
      patientById
    ),
    [attentionMessages.data, consentPatients.data, intakeCases.data, patientById]
  );
  // Sum of the server totals, so the heading counts everything even when the list stops at its limit.
  const attentionTotal = attentionSources.every((request) => request.data)
    ? attentionSources.reduce((sum, request) => sum + (request.data?.page.totalElements ?? 0), 0)
    : null;

  const nextSession = upcomingAppointments[0];
  const sessionDays = useMemo(() => groupSessionsByDay(upcomingAppointments.slice(1), now), [upcomingAppointments, now]);

  return (
    <>
      <div className="flex flex-col gap-3">
        <SectionHeader
          title="Today"
          description={longDate(new Date(renderedAt))}
          actions={
            <>
              <Button variant="outline" render={<Link href="/dashboard/patients" />} nativeButton={false}>
                New patient
              </Button>
              <Button render={<Link href="/dashboard/appointments" />} nativeButton={false}>
                Schedule session
              </Button>
            </>
          }
        />
        <PracticeCounts counts={counts} isLoading={countsLoading} />
      </div>

      {/* One column in reading order (next, attention, schedule, messages); two independent columns from xl. */}
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-x-10">
        <div className="contents xl:flex xl:flex-col xl:gap-8">
          <Section title="Next session" className="order-1 xl:order-none">
            {upcoming.error ? (
              <SectionError title="Sessions couldn't be loaded" onRetry={() => upcoming.mutate()} />
            ) : upcoming.isLoading ? (
              <NextSessionSkeleton />
            ) : nextSession ? (
              <NextSession appointment={nextSession} patient={patientById.get(nextSession.patientId)} now={now} />
            ) : (
              <NoUpcomingSessions />
            )}
          </Section>

          {!upcoming.isLoading && !upcoming.error && nextSession ? (
            <Section title="Coming up" className="order-3 xl:order-none">
              {sessionDays.length === 0 ? (
                <p className="border-t border-border py-3 text-[0.8125rem] text-muted-foreground">
                  No other sessions scheduled.
                </p>
              ) : (
                <div className="flex flex-col gap-6">
                  {sessionDays.map((day) => (
                    <div key={day.key}>
                      <h3 className="flex justify-between border-b border-border pb-1.5 text-[0.8125rem] font-medium text-muted-foreground">
                        <span>{day.label}</span>
                        <span className="tabular-nums">{day.appointments.length}</span>
                      </h3>
                      {day.appointments.map((appointment) => (
                        <SessionRow
                          key={appointment.id}
                          appointment={appointment}
                          patient={patientById.get(appointment.patientId)}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              )}
              <MoreLink href="/dashboard/appointments">Open calendar</MoreLink>
            </Section>
          ) : null}
        </div>

        <div className="contents xl:flex xl:flex-col xl:gap-8">
          <Section
            title="Needs attention"
            count={attentionTotal}
            className="order-2 xl:order-none"
          >
            {/* Only real items get the box; quiet states stay a plain line, like the other lists. */}
            {attentionSources.some((request) => request.error) ? (
              <div className="border-t border-border">
                <InlineError
                  message="Some items couldn't be loaded."
                  onRetry={() => attentionSources.forEach((request) => request.mutate())}
                />
              </div>
            ) : attentionSources.some(isPending) ? (
              <div className="border-t border-border"><RowsSkeleton rows={3} /></div>
            ) : attentionItems.length === 0 ? (
              <p className="border-t border-border py-3 text-[0.8125rem] text-muted-foreground">Nothing needs attention.</p>
            ) : (
              <div className="rounded-xl border border-border px-4 py-1">
                {attentionItems.map((item) => <AttentionRow key={item.id} item={item} />)}
              </div>
            )}
          </Section>

          <Section title="Recent messages" className="order-4 xl:order-none">
            {recentMessages.error ? (
              <div className="border-t border-border">
                <InlineError message="Messages couldn't be loaded." onRetry={() => recentMessages.mutate()} />
              </div>
            ) : recentMessages.isLoading ? (
              <div className="border-t border-border"><RowsSkeleton rows={3} /></div>
            ) : (recentMessages.data?.content ?? []).length === 0 ? (
              <p className="border-t border-border py-3 text-[0.8125rem] text-muted-foreground">No messages yet.</p>
            ) : (
              <div className="border-t border-border">
                {/* The notification service already returns the newest messages first. */}
                {(recentMessages.data?.content ?? []).map((message) => <MessageRow key={message.id} message={message} />)}
              </div>
            )}
            <MoreLink href="/dashboard/notifications">All messages</MoreLink>
          </Section>
        </div>
      </div>
    </>
  );
}

// The current time, refreshed each minute so "in 25 min" stays true while the page is open.
function useClock(start: number) {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

// SWR keeps a failed request's error while it retries, and isLoading turns true again during each retry; a
// request that has failed shows its error rather than flickering back to a skeleton.
function isPending(request: Pick<SWRResponse<unknown>, "isLoading" | "error">) {
  return request.isLoading && !request.error;
}

function total<T>(request: Pick<SWRResponse<Page<T>>, "data">) {
  return request.data ? request.data.page.totalElements : null;
}

function PracticeCounts({ counts, isLoading }: { counts: PracticeCount[]; isLoading: boolean }) {
  if (isLoading) return <Skeleton className="h-4 w-72 max-w-full" />;

  return (
    <p className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-muted-foreground tabular-nums">
      {counts.map((count) => (
        <span key={count.key}>
          <span className="font-semibold text-foreground">{count.value ?? "–"}</span> {count.text}
        </span>
      ))}
    </p>
  );
}

function Section({
  title,
  count,
  className,
  children,
}: {
  title: string;
  count?: number | null;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col", className)}>
      <h2 className="mb-2 flex items-baseline gap-2 text-[0.9375rem] leading-snug font-semibold">
        {title}
        {count ? <span className="text-[0.8125rem] font-normal text-muted-foreground tabular-nums">{count}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function NextSession({ appointment, patient, now }: { appointment: Appointment; patient?: Patient; now: number }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-xl border border-border p-5 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:px-6">
      <div>
        <p className="text-[1.875rem] leading-[1.1] font-semibold tracking-[-0.02em] tabular-nums">
          {sessionTime(appointment.scheduledAt)}
        </p>
        <p className="text-[0.8125rem] text-muted-foreground">{nextSessionWhen(appointment.scheduledAt, now)}</p>
      </div>
      <div className="min-w-0">
        <p className="break-words text-[0.9375rem] font-semibold">{patientName(patient)}</p>
        <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
          {SESSION_TYPE[appointment.type]}
          {appointment.status !== "SCHEDULED" ? <StatusBadge status={appointment.status} /> : null}
        </p>
      </div>
      <div className="col-span-2 sm:col-span-1">
        <Button variant="outline" render={<Link href="/dashboard/appointments" />} nativeButton={false}>
          Open calendar
        </Button>
      </div>
    </div>
  );
}

// The header's Schedule session stays the page's only schedule action.
function NoUpcomingSessions() {
  return (
    <div className="rounded-xl border border-border px-5 py-4 sm:px-6">
      <p className="font-semibold">No upcoming sessions</p>
      <p className="text-[0.8125rem] text-muted-foreground">Nothing is scheduled from now on.</p>
    </div>
  );
}

function SessionRow({ appointment, patient }: { appointment: Appointment; patient?: Patient }) {
  const type = SESSION_TYPE[appointment.type];
  return (
    <Link
      href="/dashboard/appointments"
      className="grid min-h-12 grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-border py-2 transition-colors duration-150 ease-out last:border-b-0 hover:bg-surface-subtle hover:shadow-[-8px_0_0_var(--surface-subtle),8px_0_0_var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:grid-cols-[4rem_minmax(0,1fr)_7rem_6.5rem]"
    >
      <span className="tabular-nums">{sessionTime(appointment.scheduledAt)}</span>
      <span className="min-w-0">
        <span className="block break-words font-medium">{patientName(patient)}</span>
        <span className="block text-[0.8125rem] text-muted-foreground sm:hidden">{type}</span>
      </span>
      <span className="hidden text-[0.8125rem] text-muted-foreground sm:block">{type}</span>
      <span className="justify-self-end">
        {appointment.status !== "SCHEDULED" ? <StatusBadge status={appointment.status} /> : null}
      </span>
    </Link>
  );
}

const ATTENTION_TONE: Record<AttentionItem["tone"], string> = {
  danger: "bg-status-danger-bg text-status-danger-fg",
  warning: "bg-status-warning-bg text-status-warning-fg",
  info: "bg-status-info-bg text-status-info-fg",
};

function AttentionRow({ item }: { item: AttentionItem }) {
  return (
    <Link
      href={item.href}
      className="flex min-h-12 items-center justify-between gap-3 border-b border-border py-2.5 transition-colors duration-150 ease-out last:border-b-0 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="min-w-0">
        <span className="block break-words font-medium">{item.title}</span>
        <span className="block text-[0.8125rem] text-muted-foreground">{item.description}</span>
      </span>
      <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-md px-2 text-xs font-medium", ATTENTION_TONE[item.tone])}>
        {item.label}
      </span>
    </Link>
  );
}

function MessageRow({ message }: { message: Notification }) {
  return (
    <Link
      href="/dashboard/notifications"
      className="flex min-h-12 items-center justify-between gap-3 border-b border-border py-2.5 transition-colors duration-150 ease-out last:border-b-0 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="min-w-0">
        <span className="block break-words font-medium">{message.subject}</span>
        <span className="block text-[0.8125rem] text-muted-foreground tabular-nums">{formatDateTime(message.createdAt)}</span>
      </span>
      {message.status !== "SENT" ? <StatusBadge status={message.status} /> : null}
    </Link>
  );
}

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="mt-3 self-start rounded-sm text-[0.8125rem] font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children} →
    </Link>
  );
}

function SectionError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-border px-5 py-4 sm:px-6">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-[0.8125rem] text-muted-foreground">The service didn&apos;t respond. Your data hasn&apos;t changed.</p>
      </div>
      <Button variant="outline" onClick={onRetry}>Try again</Button>
    </div>
  );
}

function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 py-3">
      <p className="text-[0.8125rem] text-muted-foreground">{message}</p>
      <Button variant="ghost" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}

function NextSessionSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the next session" className="flex flex-col gap-3 rounded-xl border border-border p-5 sm:px-6">
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-4 w-3/5" />
      <Skeleton className="h-3 w-2/5" />
    </div>
  );
}

function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

function patientName(patient?: Patient) {
  return patient?.preferredName || patient?.fullName || "Patient";
}
