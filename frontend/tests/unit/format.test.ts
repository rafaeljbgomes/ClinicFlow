import { describe, expect, it } from "vitest";
import { formatEnum, patientName } from "@/lib/format";

describe("formatEnum", () => {
  it.each([
    ["IN_PERSON", "In person"],
    ["NO_SHOW", "No show"],
    ["AppointmentScheduled", "Appointment scheduled"],
    ["SMS", "SMS"],
  ])("shows %s as %s", (value, expected) => {
    // Act
    const label = formatEnum(value);

    // Assert
    expect(label).toBe(expected);
  });
});

describe("patientName", () => {
  it.each([
    [{ preferredName: "Ana", fullName: "Ana Martins" }, "Ana"],
    [{ preferredName: null, fullName: "Ana Martins" }, "Ana Martins"],
    [undefined, "Patient"],
  ])("names %o as %s", (patient, expected) => {
    // Act
    const name = patientName(patient);

    // Assert
    expect(name).toBe(expected);
  });
});
