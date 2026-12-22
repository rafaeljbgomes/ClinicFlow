import { describe, expect, it } from "vitest";
import {
  ATTENTION_LIMIT,
  deriveAttentionItems,
  groupSessionsByDay,
  nextSessionWhen,
  practiceCounts,
  startOfMonth,
  upcomingQueryStart,
} from "@/lib/dashboard-insights";
import type { Appointment, ClinicalCase, Notification, Patient } from "@/lib/types";

const now = new Date("2026-09-10T09:00:00.000Z").getTime();

function patient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: "patient-1",
    psychologistId: "psychologist-1",
    email: "patient@example.com",
    fullName: "Ari Silva",
    phone: null,
    preferredName: null,
    birthDate: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    emergencyContactRelationship: null,
    contactPreference: "EMAIL",
    consentStatus: "GRANTED",
    consentUpdatedAt: "2026-09-01T09:00:00.000Z",
    status: "ACTIVE",
    createdAt: "2026-09-01T09:00:00.000Z",
    updatedAt: "2026-09-01T09:00:00.000Z",
    version: 0,
    ...overrides,
  };
}

function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: "appointment-1",
    psychologistId: "psychologist-1",
    patientId: "patient-1",
    scheduledAt: "2026-09-10T10:00:00.000Z",
    status: "SCHEDULED",
    type: "IN_PERSON",
    cancellationReason: null,
    version: 0,
    ...overrides,
  };
}

function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: "message-1",
    eventId: "event-1",
    eventType: "AppointmentScheduled",
    psychologistId: "psychologist-1",
    type: "EMAIL",
    status: "FAILED",
    recipient: null,
    subject: "Appointment reminder",
    createdAt: "2026-09-10T08:00:00.000Z",
    sentAt: null,
    ...overrides,
  };
}

// Local wall-clock time, so day grouping is tested the way the browser sees it.
function local(day: number, hour: number, minute = 0) {
  return new Date(2026, 11, day, hour, minute);
}

function clinicalCase(overrides: Partial<ClinicalCase> = {}): ClinicalCase {
  return {
    id: "case-1",
    psychologistId: "psychologist-1",
    patientId: "patient-1",
    presentingConcern: "Initial consultation",
    status: "ACTIVE",
    openedAt: "2026-09-01T09:00:00.000Z",
    closedAt: null,
    createdAt: "2026-09-01T09:00:00.000Z",
    updatedAt: "2026-09-01T09:00:00.000Z",
    version: 0,
    ...overrides,
  };
}

describe("dashboard insights", () => {
  it("starts the month at local midnight on its first day", () => {
    // Act
    const start = new Date(startOfMonth(now));

    // Assert
    expect([start.getFullYear(), start.getMonth(), start.getDate(), start.getHours(), start.getMinutes()])
      .toEqual([2026, 8, 1, 0, 0]);
  });
});

describe("practiceCounts", () => {
  it("describes server-side totals in words", () => {
    // Act
    const counts = practiceCounts({
      patients: 42, newThisMonth: 3, upcomingThisWeek: 11, activeCases: 18, intakeCases: 2, attentionMessages: 1,
    });

    // Assert
    expect(counts.map(({ value, text }) => `${value} ${text}`)).toEqual([
      "42 patients, 3 new this month",
      "11 sessions in the next 7 days",
      "18 active cases, 2 in intake",
      "1 message needs attention",
    ]);
  });

  it("uses the singular for one patient, session and case", () => {
    // Act
    const counts = practiceCounts({
      patients: 1, newThisMonth: 0, upcomingThisWeek: 1, activeCases: 1, intakeCases: 0, attentionMessages: 0,
    });

    // Assert
    expect(counts.map((count) => count.text)).toEqual([
      "patient",
      "session in the next 7 days",
      "active case",
      "messages need attention",
    ]);
  });

  it("keeps a failed count empty rather than reporting zero", () => {
    // Act
    const counts = practiceCounts({
      patients: null, newThisMonth: null, upcomingThisWeek: 4, activeCases: null, intakeCases: null, attentionMessages: 0,
    });

    // Assert
    expect(counts.map((count) => count.value)).toEqual([null, 4, null, 0]);
  });
});

describe("deriveAttentionItems", () => {
  it("labels each item in words as well as by tone", () => {
    // Arrange
    const patients = [patient({ id: "revoked", consentStatus: "REVOKED" }), patient({ id: "pending", consentStatus: "PENDING" })];
    const cases = [clinicalCase({ id: "intake", status: "INTAKE" })];
    const messages = [notification({ id: "failed", status: "FAILED" }), notification({ id: "queued", status: "PENDING" })];

    // Act
    const items = deriveAttentionItems(patients, cases, messages, new Map());

    // Assert
    expect(items.map(({ id, tone, label }) => [id, tone, label])).toEqual([
      ["consent-revoked", "danger", "Revoked"],
      ["message-failed", "danger", "Failed"],
      ["consent-pending", "warning", "Pending"],
      ["message-queued", "warning", "Pending"],
      ["case-intake", "info", "Intake"],
    ]);
  });

  it("names intake items from the patient lookup", () => {
    // Arrange
    const named = patient({ id: "patient-7", fullName: "Rita Gomes" });
    const cases = [clinicalCase({ id: "intake-7", patientId: "patient-7", status: "INTAKE" })];

    // Act
    const items = deriveAttentionItems([], cases, [], new Map([[named.id, named]]));

    // Assert
    expect(items).toEqual([expect.objectContaining({ id: "case-intake-7", title: "Rita Gomes" })]);
  });

  it("falls back to a generic name when the lookup has none", () => {
    // Arrange
    const cases = [clinicalCase({ id: "intake-8", patientId: "unknown", status: "INTAKE" })];

    // Act
    const items = deriveAttentionItems([], cases, [], new Map());

    // Assert
    expect(items).toEqual([expect.objectContaining({ title: "Patient" })]);
  });

  it("links each item to the page where it is resolved", () => {
    // Arrange
    const patients = [patient({ consentStatus: "PENDING" })];
    const cases = [clinicalCase({ status: "INTAKE" })];
    const messages = [notification()];

    // Act
    const items = deriveAttentionItems(patients, cases, messages, new Map());

    // Assert
    expect(items.map((item) => item.href)).toEqual(["/dashboard/notifications", "/dashboard/patients", "/dashboard/clinical"]);
  });

  it("ignores patients and messages that no longer need attention", () => {
    // Arrange
    const patients = [patient({ consentStatus: "GRANTED" })];
    const messages = [notification({ status: "SENT" })];

    // Act
    const items = deriveAttentionItems(patients, [], messages, new Map());

    // Assert
    expect(items).toEqual([]);
  });

  it("stops at the list limit with the most serious items kept", () => {
    // Arrange
    const cases = Array.from({ length: ATTENTION_LIMIT }, (_, index) => clinicalCase({ id: `intake-${index}`, status: "INTAKE" }));
    const patients = [patient({ id: "revoked", consentStatus: "REVOKED" })];

    // Act
    const items = deriveAttentionItems(patients, cases, [], new Map());

    // Assert
    expect([items.length, items[0].id]).toEqual([ATTENTION_LIMIT, "consent-revoked"]);
  });
});

describe("groupSessionsByDay", () => {
  it("groups sessions under today, tomorrow and later dates", () => {
    // Arrange
    const sessions = [
      appointment({ id: "a", scheduledAt: local(21, 11, 30).toISOString() }),
      appointment({ id: "b", scheduledAt: local(21, 14).toISOString() }),
      appointment({ id: "c", scheduledAt: local(22, 9).toISOString() }),
      appointment({ id: "d", scheduledAt: local(23, 15).toISOString() }),
    ];

    // Act
    const days = groupSessionsByDay(sessions, local(21, 9, 35).getTime());

    // Assert
    expect(days.map((day) => [day.label, day.appointments.map((session) => session.id)])).toEqual([
      ["Later today", ["a", "b"]],
      ["Tomorrow, Tuesday 22 December", ["c"]],
      ["Wednesday 23 December", ["d"]],
    ]);
  });

  it("names today, yesterday and another year for a list that includes past sessions", () => {
    // Arrange
    const sessions = [
      appointment({ id: "a", scheduledAt: local(21, 8).toISOString() }),
      appointment({ id: "b", scheduledAt: local(20, 14).toISOString() }),
      appointment({ id: "c", scheduledAt: new Date(2025, 11, 23, 15).toISOString() }),
    ];

    // Act
    const days = groupSessionsByDay(sessions, local(21, 9, 35).getTime(), "Today");

    // Assert
    expect(days.map((day) => day.label)).toEqual([
      "Today",
      "Yesterday, Sunday 20 December",
      "Tuesday 23 December 2025",
    ]);
  });

  it("returns no days when there are no sessions", () => {
    // Act
    const days = groupSessionsByDay([], local(21, 9).getTime());

    // Assert
    expect(days).toEqual([]);
  });
});

describe("nextSessionWhen", () => {
  it.each([
    [local(21, 10).toISOString(), "in 25 min"],
    [local(21, 11, 35).toISOString(), "in 2 h"],
    [local(21, 12, 5).toISOString(), "in 2 h 30 min"],
    [local(21, 9, 35).toISOString(), "Now"],
    [local(21, 9, 31).toISOString(), "Started"],
    [local(22, 9).toISOString(), "Tomorrow"],
    [local(24, 9).toISOString(), "Thursday 24 December"],
  ])("describes a session at %s as %s", (scheduledAt, expected) => {
    // Act
    const when = nextSessionWhen(scheduledAt, local(21, 9, 35).getTime());

    // Assert
    expect(when).toBe(expected);
  });
});

describe("upcomingQueryStart", () => {
  it("gives the same start to visits within one five-minute step", () => {
    // Arrange
    const firstVisit = new Date("2026-09-10T09:01:12.345Z").getTime();
    const laterVisit = new Date("2026-09-10T09:04:59.999Z").getTime();

    // Act
    const starts = [upcomingQueryStart(firstVisit), upcomingQueryStart(laterVisit)];

    // Assert
    expect(starts).toEqual(Array(2).fill(new Date("2026-09-10T09:00:00.000Z").getTime()));
  });

  it("moves on when the next step begins", () => {
    // Arrange
    const nextStep = new Date("2026-09-10T09:05:00.000Z").getTime();

    // Act
    const start = upcomingQueryStart(nextStep);

    // Assert
    expect(start).toBe(nextStep);
  });
});
