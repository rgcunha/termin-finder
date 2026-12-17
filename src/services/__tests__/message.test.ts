import { describe, expect, it } from "bun:test";
import { preventiveServices } from "../../config/preventive-services";
import { formatAppointments } from "../message";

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
