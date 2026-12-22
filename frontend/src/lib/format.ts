import type { Patient } from "@/lib/types";

export function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

// An enum value or event name as a label, in sentence case: IN_PERSON is "In person".
export function formatEnum(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\bsms\b/g, "SMS")
    .replace(/^./, (first) => first.toUpperCase());
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(value));
}

export function patientName(patient: Pick<Patient, "preferredName" | "fullName"> | undefined) {
  return patient?.preferredName || patient?.fullName || "Patient";
}
