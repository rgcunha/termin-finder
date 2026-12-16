import { describe, expect, it } from "bun:test";
import { formatAppointments } from "../message";

describe("formatAppointments", () => {
  it("lists each practice with its slots in Berlin time and one booking link", () => {
    const text = formatAppointments([
      {
        practiceName: "Praxis 1",
        starts: ["2026-12-17T07:00:00.000Z", "2026-12-17T17:30:00.000+01:00"],
        url: "https://example.test/1",
      },
      {
        practiceName: "Praxis 2",
        starts: ["2026-12-18T09:30:00.000+01:00"],
        url: "https://example.test/2",
      },
    ]);

    expect(text).toBe(
      [
        "📆 Free COVID-19 vaccination slots:",
        "Praxis 1\n• Thu 17 Dec, 08:00\n• Thu 17 Dec, 17:30\nhttps://example.test/1",
        "Praxis 2\n• Fri 18 Dec, 09:30\nhttps://example.test/2",
      ].join("\n\n")
    );
  });
});
