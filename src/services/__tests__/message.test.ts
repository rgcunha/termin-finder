import { describe, expect, it } from "bun:test";
import type { Coverage } from "../../clients/health-profile";
import { type CheckupId, preventiveServices } from "../../config/preventive-services";
import { formatAppointments, formatCoverages } from "../message";

describe("formatAppointments", () => {
  it("lists each practice with its slots in Berlin time and one booking link", () => {
    const text = formatAppointments(preventiveServices.skin, [
      {
        practiceName: "Praxis 1",
        slots: ["2026-12-17T07:00:00.000Z", "2026-12-17T17:30:00.000+01:00"],
        url: "https://example.test/1",
      },
      {
        practiceName: "Praxis 2",
        slots: ["2026-12-18T09:30:00.000+01:00"],
        url: "https://example.test/2",
      },
    ]);

    expect(text).toBe(
      [
        "📆 Skin cancer screening: free slots",
        "Praxis 1\n• Thu 17 Dec, 08:00\n• Thu 17 Dec, 17:30\nhttps://example.test/1",
        "Praxis 2\n• Fri 18 Dec, 09:30\nhttps://example.test/2",
      ].join("\n\n")
    );
  });

  it("marks new slots", () => {
    const oldSlot = "2026-12-17T08:00:00.000+01:00";
    const newSlot = "2026-12-18T09:30:00.000+01:00";
    const appointment = { practiceName: "Praxis 1", url: "https://example.test/1" };

    const text = formatAppointments(preventiveServices.skin, [
      { ...appointment, slots: [oldSlot, newSlot], newSlots: [newSlot] },
    ]);

    expect(text).toContain("• Thu 17 Dec, 08:00\n• Fri 18 Dec, 09:30 🆕\n");
  });
});

const sources = {
  skin: "https://example.test/kfe",
  checkup: "https://example.test/gu",
  dentist: "https://example.test/bmg",
};

function toCoverage(checkupId: CheckupId, coverage: Partial<Coverage>): Coverage {
  return {
    checkupId,
    coveredNow: false,
    coveredFrom: null,
    coveredFromAge: null,
    sourceUrl: sources[checkupId],
    sourceCheckedOn: "2026-12-17",
    ...coverage,
  };
}

describe("formatCoverages", () => {
  it("says for the age group what each check-up is covered from, with its source", () => {
    const text = formatCoverages("35-59", [
      toCoverage("skin", { coveredFrom: "2027" }),
      toCoverage("checkup", { coveredNow: true }),
      toCoverage("dentist", { coveredFrom: "2027-H1" }),
    ]);

    expect(text).toBe(
      [
        "🩺 What public insurance covers for you, age 35–59:",
        "• Skin cancer screening: covered again from 2027\n• General check-up: covered now\n• Dentist check-up: covered again from January 2027",
        "Sources:\n• Skin cancer screening, checked on 17 Dec 2026: https://example.test/kfe\n• General check-up, checked on 17 Dec 2026: https://example.test/gu\n• Dentist check-up, checked on 17 Dec 2026: https://example.test/bmg",
      ].join("\n\n")
    );
  });

  it("names the second half-year, the age it's covered from, and the oldest age group", () => {
    const text = formatCoverages("75+", [
      toCoverage("skin", { coveredFromAge: 35 }),
      toCoverage("dentist", { coveredFrom: "2026-H2" }),
    ]);

    expect(text).toContain("age 75 or older:");
    expect(text).toContain("• Skin cancer screening: covered from age 35\n");
    expect(text).toContain("• Dentist check-up: covered again from July 2026\n");
  });

  it("marks the check-ups with a reminder", () => {
    const text = formatCoverages(
      "35-59",
      [toCoverage("skin", { coveredNow: true }), toCoverage("dentist", { coveredFrom: "2027-H1" })],
      ["dentist"]
    );

    expect(text).toContain("• Skin cancer screening: covered now\n");
    expect(text).toContain("• Dentist check-up: covered again from January 2027 🔔\n");
  });

  it("never gives medical advice", () => {
    const text = formatCoverages("18-34", [toCoverage("checkup", { coveredNow: true })]);

    expect(text).not.toMatch(/\b(need|should|must|risk|overdue|due)\b/i);
  });
});
