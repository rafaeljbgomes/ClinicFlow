"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import useSWR from "swr";
import { z } from "zod";
import { MoreHorizontalIcon } from "lucide-react";
import { toast } from "sonner";
import { ListPager } from "@/components/list-pager";
import { PatientPicker } from "@/components/patient-picker";
import { EmptyLine, InlineError, RowsSkeleton } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { STALE_VERSION_MESSAGE, StaleVersionAlert } from "@/components/stale-version-alert";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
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
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch, isStaleVersion, referenceDataOptions, swrFetcher } from "@/lib/api-client";
import { groupSessionsByDay, longDate, sessionTime } from "@/lib/dashboard-insights";
import { formatEnum, patientName } from "@/lib/format";
import { listPath } from "@/lib/list-path";
import { PATIENT_COUNT_PATH, usePatientLookup } from "@/lib/patient-lookup";
import type { Appointment, AppointmentStatus, AppointmentType, Page, Patient } from "@/lib/types";

const PAGE_SIZE = 20;

type ScheduleView = "UPCOMING" | "PAST";

const scheduleSchema = z.object({
  patientId: z.string().uuid("Select a patient"),
  scheduledAt: z.string().min(1, "Date and time are required"),
  type: z.enum(["ONLINE", "IN_PERSON"]),
});

const rescheduleSchema = z.object({
  newDate: z.string().min(1, "Date and time are required"),
});

const cancelSchema = z.object({
  reason: z.string().min(3, "Reason is required").max(500),
});

type ScheduleValues = z.infer<typeof scheduleSchema>;
type RescheduleValues = z.infer<typeof rescheduleSchema>;
type CancelValues = z.infer<typeof cancelSchema>;

export default function AppointmentsPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | "ALL">("ALL");
  const [view, setView] = useState<ScheduleView>("UPCOMING");
  const [pageNumber, setPageNumber] = useState(0);
  const [startOfToday] = useState(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today.toISOString();
  });
  // The service filters, orders and pages the schedule (ADR-029); upcoming runs forward from today,
  // past runs backward from it.
  const appointments = useSWR<Page<Appointment>>(listPath("/api/appointments", {
    from: view === "UPCOMING" ? startOfToday : undefined,
    to: view === "PAST" ? startOfToday : undefined,
    order: view === "PAST" ? "DESC" : "ASC",
    status: statusFilter === "ALL" ? undefined : statusFilter,
    page: pageNumber,
    size: PAGE_SIZE,
  }), swrFetcher, { keepPreviousData: true });
  const visibleAppointments = appointments.data?.content ?? [];
  const sessionDays = groupSessionsByDay(visibleAppointments, new Date(startOfToday).getTime(), `Today, ${longDate(new Date(startOfToday))}`);
  // Names for the sessions on this page only; the patient list itself is paged (ADR-029).
  const patients = usePatientLookup(visibleAppointments.map((appointment) => appointment.patientId));
  const patientCount = useSWR<Page<Patient>>(PATIENT_COUNT_PATH, swrFetcher, referenceDataOptions);

  async function schedule(values: ScheduleValues) {
    await apiFetch<Appointment>("/api/appointments", {
      method: "POST",
      body: {
        patientId: values.patientId,
        scheduledAt: new Date(values.scheduledAt).toISOString(),
        type: values.type,
      },
    });
    toast.success("Appointment scheduled");
    setCreateOpen(false);
    await appointments.mutate();
  }

  async function complete(appointment: Appointment) {
    try {
      await apiFetch<Appointment>(`/api/appointments/${appointment.id}/complete`, {
        method: "PATCH",
        expectedVersion: appointment.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      toast.error(`${STALE_VERSION_MESSAGE} Check the latest appointment and try again.`);
      await appointments.mutate();
      return;
    }
    toast.success("Appointment completed. Review the clinical record for session notes.");
    await appointments.mutate();
  }

  return (
    <>
      <SectionHeader
        title="Calendar"
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger render={<Button disabled={!patientCount.data?.page.totalElements} />}>
              Schedule session
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Schedule session</DialogTitle>
                <DialogDescription>
                  Choose the patient, time, and session format.
                </DialogDescription>
              </DialogHeader>
              <ScheduleForm onSubmit={schedule} />
            </DialogContent>
          </Dialog>
        }
      />

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={view} onValueChange={(value) => { setView(value as ScheduleView); setPageNumber(0); }}>
            <SelectTrigger className="w-full sm:w-40" aria-label="Schedule view"><SelectValue>{view === "UPCOMING" ? "Upcoming" : "Past"}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="UPCOMING">Upcoming</SelectItem>
              <SelectItem value="PAST">Past</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value as AppointmentStatus | "ALL"); setPageNumber(0); }}>
            <SelectTrigger className="w-full sm:w-44" aria-label="Session status"><SelectValue>{statusFilter === "ALL" ? "All sessions" : formatEnum(statusFilter)}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All sessions</SelectItem>
              <SelectItem value="SCHEDULED">Scheduled</SelectItem>
              <SelectItem value="RESCHEDULED">Rescheduled</SelectItem>
              <SelectItem value="COMPLETED">Completed</SelectItem>
              <SelectItem value="CANCELLED">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {appointments.error ? (
          <InlineError message="Sessions couldn't be loaded." onRetry={() => appointments.mutate()} />
        ) : patients.error ? (
          <InlineError message="Patient names couldn't be loaded." onRetry={() => patients.mutate()} />
        ) : null}
        {!appointments.data ? (
          appointments.error ? null : <RowsSkeleton />
        ) : visibleAppointments.length === 0 ? (
          <EmptyLine>
            {statusFilter !== "ALL" ? "No sessions match this view." : view === "UPCOMING" ? "No upcoming sessions." : "No past sessions."}
          </EmptyLine>
        ) : (
          sessionDays.map((day) => (
            <section key={day.key} aria-label={day.label}>
              <h2 className="flex justify-between border-b border-border pb-1.5 text-[0.8125rem] font-medium text-muted-foreground">
                <span>{day.label}</span>
                <span className="tabular-nums">{day.appointments.length}</span>
              </h2>
              {day.appointments.map((appointment) => (
                <SessionRow
                  key={appointment.id}
                  appointment={appointment}
                  normalStatus={view === "PAST" ? "COMPLETED" : "SCHEDULED"}
                  patient={patients.byId.get(appointment.patientId)}
                  onCancel={() => setCancelling(appointment)}
                  onComplete={() => complete(appointment)}
                  onReschedule={() => setRescheduling(appointment)}
                />
              ))}
            </section>
          ))
        )}
        <ListPager
          page={appointments.data?.page}
          noun="sessions"
          onPageChange={setPageNumber}
          disabled={appointments.isValidating}
        />
      </div>

      <RescheduleDialog
        appointment={rescheduling}
        onOpenChange={(open) => !open && setRescheduling(null)}
        onDone={async () => {
          setRescheduling(null);
          await appointments.mutate();
        }}
      />
      <CancelDialog
        appointment={cancelling}
        onOpenChange={(open) => !open && setCancelling(null)}
        onDone={async () => {
          setCancelling(null);
          await appointments.mutate();
        }}
      />
    </>
  );
}

function SessionRow({
  appointment,
  normalStatus,
  patient,
  onCancel,
  onComplete,
  onReschedule,
}: {
  appointment: Appointment;
  // The status every session in this view is expected to have, so only the others carry a badge.
  normalStatus: AppointmentStatus;
  patient?: Patient;
  onCancel: () => void;
  onComplete: () => void;
  onReschedule: () => void;
}) {
  const type = formatEnum(appointment.type);
  return (
    <div className="grid min-h-12 grid-cols-[3.5rem_minmax(0,1fr)_auto_2rem] items-center gap-3 border-b border-border py-2 last:border-b-0 sm:grid-cols-[4rem_minmax(0,1fr)_7rem_6.5rem_2rem]">
      <span className="tabular-nums">{sessionTime(appointment.scheduledAt)}</span>
      <span className="min-w-0">
        <span className="block break-words font-medium">{patientName(patient)}</span>
        <span className="block text-[0.8125rem] text-muted-foreground sm:hidden">{type}</span>
      </span>
      <span className="hidden text-[0.8125rem] text-muted-foreground sm:block">{type}</span>
      <span className="justify-self-end">
        {appointment.status !== normalStatus ? <StatusBadge status={appointment.status} /> : null}
      </span>
      {appointment.status === "SCHEDULED" || appointment.status === "RESCHEDULED" ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
            <MoreHorizontalIcon />
            <span className="sr-only">Session actions</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Session actions</DropdownMenuLabel>
              <DropdownMenuItem onClick={onReschedule}>Reschedule</DropdownMenuItem>
              <DropdownMenuItem onClick={onComplete}>Mark complete</DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onClick={onCancel}>
                Cancel
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

function ScheduleForm({
  onSubmit,
}: {
  onSubmit: (values: ScheduleValues) => Promise<void>;
}) {
  const form = useForm<ScheduleValues>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: {
      patientId: "",
      scheduledAt: "",
      type: "ONLINE",
    },
  });

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <FieldGroup>
        <Controller
          control={form.control}
          name="patientId"
          render={({ field }) => (
            <Field data-invalid={!!form.formState.errors.patientId}>
              <FieldLabel>Patient</FieldLabel>
              <PatientPicker
                value={field.value}
                onChange={field.onChange}
                invalid={!!form.formState.errors.patientId}
              />
              <FieldError>{form.formState.errors.patientId?.message}</FieldError>
            </Field>
          )}
        />

        <Field data-invalid={!!form.formState.errors.scheduledAt}>
          <FieldLabel htmlFor="scheduledAt">Date and time</FieldLabel>
          <Input
            id="scheduledAt"
            type="datetime-local"
            aria-invalid={!!form.formState.errors.scheduledAt}
            {...form.register("scheduledAt")}
          />
          <FieldError>{form.formState.errors.scheduledAt?.message}</FieldError>
        </Field>

        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <Field data-invalid={!!form.formState.errors.type}>
              <FieldLabel>Type</FieldLabel>
              <Select
                value={field.value}
                onValueChange={(value) => field.onChange(value as AppointmentType)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select type">
                    {formatEnum(field.value)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="ONLINE">Online</SelectItem>
                    <SelectItem value="IN_PERSON">In person</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldError>{form.formState.errors.type?.message}</FieldError>
            </Field>
          )}
        />

        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Scheduling" : "Schedule session"}
        </Button>
      </FieldGroup>
    </form>
  );
}

// The appointment may have moved on (completed, cancelled), so reloading closes the dialog on the latest list.
async function reload(setConflict: (conflict: boolean) => void, onDone: () => Promise<void>) {
  setConflict(false);
  await onDone();
}

function RescheduleDialog({
  appointment,
  onOpenChange,
  onDone,
}: {
  appointment: Appointment | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => Promise<void>;
}) {
  const form = useForm<RescheduleValues>({
    resolver: zodResolver(rescheduleSchema),
    values: { newDate: "" },
  });
  const [conflict, setConflict] = useState(false);

  async function submit(values: RescheduleValues) {
    if (!appointment) return;
    try {
      await apiFetch<Appointment>(`/api/appointments/${appointment.id}/reschedule`, {
        method: "PATCH",
        body: { newDate: new Date(values.newDate).toISOString() },
        expectedVersion: appointment.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      setConflict(true);
      return;
    }
    toast.success("Appointment rescheduled");
    await onDone();
  }

  function changeOpen(open: boolean) {
    if (!open) setConflict(false);
    onOpenChange(open);
  }

  return (
    <Dialog open={!!appointment} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reschedule session</DialogTitle>
          <DialogDescription>
            Choose a new date and time for this session.
          </DialogDescription>
        </DialogHeader>
        {conflict ? <StaleVersionAlert onReload={() => reload(setConflict, onDone)} /> : null}
        <form onSubmit={form.handleSubmit(submit)}>
          <FieldGroup>
            <Field data-invalid={!!form.formState.errors.newDate}>
              <FieldLabel htmlFor="newDate">New date and time</FieldLabel>
              <Input
                id="newDate"
                type="datetime-local"
                aria-invalid={!!form.formState.errors.newDate}
                {...form.register("newDate")}
              />
              <FieldError>{form.formState.errors.newDate?.message}</FieldError>
            </Field>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Saving" : "Reschedule"}
            </Button>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  appointment,
  onOpenChange,
  onDone,
}: {
  appointment: Appointment | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => Promise<void>;
}) {
  const form = useForm<CancelValues>({
    resolver: zodResolver(cancelSchema),
    values: { reason: "" },
  });
  const [conflict, setConflict] = useState(false);

  async function submit(values: CancelValues) {
    if (!appointment) return;
    try {
      await apiFetch<Appointment>(`/api/appointments/${appointment.id}/cancel`, {
        method: "PATCH",
        body: values,
        expectedVersion: appointment.version,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      setConflict(true);
      return;
    }
    toast.success("Appointment cancelled");
    await onDone();
  }

  function changeOpen(open: boolean) {
    if (!open) setConflict(false);
    onOpenChange(open);
  }

  return (
    <Dialog open={!!appointment} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel session</DialogTitle>
          <DialogDescription>
            Store a short reason so the appointment history stays clear.
          </DialogDescription>
        </DialogHeader>
        {conflict ? <StaleVersionAlert onReload={() => reload(setConflict, onDone)} /> : null}
        <form onSubmit={form.handleSubmit(submit)}>
          <FieldGroup>
            <Field data-invalid={!!form.formState.errors.reason}>
              <FieldLabel htmlFor="reason">Reason</FieldLabel>
              <Input
                id="reason"
                aria-invalid={!!form.formState.errors.reason}
                {...form.register("reason")}
              />
              <FieldError>{form.formState.errors.reason?.message}</FieldError>
            </Field>
            <Button
              type="submit"
              variant="destructive"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting ? "Cancelling" : "Cancel session"}
            </Button>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
