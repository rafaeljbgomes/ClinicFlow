import type { Appointment, ClinicalCase, Notification, Patient } from "@/lib/types";

export type AttentionItem = {
  id: string;
  title: string;
  description: string;
  href: string;
  tone: "danger" | "warning" | "info";
  // The status in words, so the tone is never carried by colour alone.
  label: string;
};

// One count on the dashboard's summary line. A null value is a count that could not be loaded, which the page
// shows as a dash rather than a misleading zero.
export type PracticeCount = {
  key: string;
  value: number | null;
  text: string;
};

export type SessionDay = {
  key: string;
  label: string;
  appointments: Appointment[];
};

// Statuses of appointments that still need to happen; the dashboard counts and lists only these.
export const OPEN_APPOINTMENT_STATUSES = ["SCHEDULED", "RESCHEDULED"] as const;
// Messages in these statuses need the psychologist's attention.
export const ATTENTION_NOTIFICATION_STATUSES = ["PENDING", "FAILED"] as const;
export const UPCOMING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const UPCOMING_QUERY_STEP_MS = 5 * 60 * 1000;
// The attention list shows at most this many items, so no source needs more than this from the server.
export const ATTENTION_LIMIT = 5;
// Patients whose consent needs a follow-up.
export const CONSENT_FOLLOW_UP_STATUSES = ["PENDING", "REVOKED"] as const;

const MINUTE_MS = 60 * 1000;
const TONE_ORDER: Record<AttentionItem["tone"], number> = { danger: 0, warning: 1, info: 2 };

// The upcoming-session queries start on a five-minute step rather than at the exact time. The time is part
// of the SWR key, so an exact one would never match and coming back to the dashboard could not reuse a read.
// A session that began a few minutes ago can stay listed, which is harmless while it is still open.
export function upcomingQueryStart(now: number) {
  return now - (now % UPCOMING_QUERY_STEP_MS);
}

// The first instant of the local month containing `now`, as the patient list's createdFrom filter.
export function startOfMonth(now: number): string {
  const start = new Date(now);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return start.toISOString();
}

// Every count is a server-side total (ADR-029); null marks one whose request failed.
export function practiceCounts(totals: {
  patients: number | null;
  newThisMonth: number | null;
  upcomingThisWeek: number | null;
  activeCases: number | null;
  intakeCases: number | null;
  attentionMessages: number | null;
}): PracticeCount[] {
  const { patients, newThisMonth, upcomingThisWeek, activeCases, intakeCases, attentionMessages } = totals;

  return [
    {
      key: "patients",
      value: patients,
      text: (patients === 1 ? "patient" : "patients") + (newThisMonth ? `, ${newThisMonth} new this month` : ""),
    },
    {
      key: "upcoming",
      value: upcomingThisWeek,
      text: `${upcomingThisWeek === 1 ? "session" : "sessions"} in the next 7 days`,
    },
    {
      key: "cases",
      value: activeCases,
      text: (activeCases === 1 ? "active case" : "active cases") + (intakeCases ? `, ${intakeCases} in intake` : ""),
    },
    {
      key: "messages",
      value: attentionMessages,
      text: attentionMessages === 1 ? "message needs attention" : "messages need attention",
    },
  ];
}

// `consentPatients` is the server-filtered first page of patients whose consent needs a follow-up,
// `intakeCases` the first page of INTAKE cases, most recently opened first, and `attentionMessages` the first
// page of pending or failed messages. `patientById` names the cases. The most serious items come first.
export function deriveAttentionItems(
  consentPatients: Patient[],
  intakeCases: ClinicalCase[],
  attentionMessages: Notification[],
  patientById: ReadonlyMap<string, Patient>
): AttentionItem[] {
  const consent = consentPatients
    .filter((patient) => patient.consentStatus === "PENDING" || patient.consentStatus === "REVOKED")
    .map((patient): AttentionItem => patient.consentStatus === "REVOKED"
      ? { id: `consent-${patient.id}`, title: patient.fullName, description: "Review consent", href: "/dashboard/patients", tone: "danger", label: "Revoked" }
      : { id: `consent-${patient.id}`, title: patient.fullName, description: "Consent not yet given", href: "/dashboard/patients", tone: "warning", label: "Pending" });
  const messages = attentionMessages
    .filter((message) => message.status === "FAILED" || message.status === "PENDING")
    .map((message): AttentionItem => message.status === "FAILED"
      ? { id: `message-${message.id}`, title: message.subject, description: "Not delivered", href: "/dashboard/notifications", tone: "danger", label: "Failed" }
      : { id: `message-${message.id}`, title: message.subject, description: "Not sent yet", href: "/dashboard/notifications", tone: "warning", label: "Pending" });
  const intake = intakeCases.map((clinicalCase): AttentionItem => ({
    id: `case-${clinicalCase.id}`,
    title: patientById.get(clinicalCase.patientId)?.fullName ?? "Patient",
    description: "Complete case intake",
    href: "/dashboard/clinical",
    tone: "info",
    label: "Intake",
  }));

  // Array.prototype.sort is stable, so items of one tone keep their source order.
  return [...consent, ...messages, ...intake]
    .sort((left, right) => TONE_ORDER[left.tone] - TONE_ORDER[right.tone])
    .slice(0, ATTENTION_LIMIT);
}

// Groups sessions by local calendar day, in the order given (the server returns them soonest first).
// `todayLabel` names today's group; the calendar also lists sessions that already happened today.
export function groupSessionsByDay(appointments: Appointment[], now: number, todayLabel = "Later today"): SessionDay[] {
  const days: SessionDay[] = [];
  for (const appointment of appointments) {
    const date = new Date(appointment.scheduledAt);
    const key = localDayKey(date);
    const day = days.find((candidate) => candidate.key === key);
    if (day) day.appointments.push(appointment);
    else days.push({ key, label: dayLabel(date, now, todayLabel), appointments: [appointment] });
  }
  return days;
}

// When the next session happens, relative to `now`: minutes or hours today, otherwise the day.
export function nextSessionWhen(scheduledAt: string, now: number): string {
  const date = new Date(scheduledAt);
  const offset = daysBetween(now, date.getTime());
  if (offset === 1) return "Tomorrow";
  if (offset !== 0) return longDate(date);

  const minutes = Math.round((date.getTime() - now) / MINUTE_MS);
  if (minutes < 0) return "Started";
  if (minutes === 0) return "Now";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `in ${hours} h ${rest} min` : `in ${hours} h`;
}

export function sessionTime(scheduledAt: string): string {
  return new Date(scheduledAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function longDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

function dayLabel(date: Date, now: number, todayLabel: string): string {
  const offset = daysBetween(now, date.getTime());
  if (offset === 0) return todayLabel;
  if (offset === 1) return `Tomorrow, ${longDate(date)}`;
  if (offset === -1) return `Yesterday, ${longDate(date)}`;
  // Another year's date would be ambiguous without it.
  return date.getFullYear() === new Date(now).getFullYear() ? longDate(date) : `${longDate(date)} ${date.getFullYear()}`;
}

// Whole local days from `from` to `to`; rounding absorbs the hour a daylight-saving change adds or removes.
function daysBetween(from: number, to: number): number {
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);
  const end = new Date(to);
  end.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - start.getTime()) / (24 * 60 * MINUTE_MS));
}

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}
