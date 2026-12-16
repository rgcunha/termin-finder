import { describe, expect, it } from "bun:test";
import { formatAppointments } from "../message";

describe("formatAppointments", () => {
  it("lists practice, Berlin time and booking link", () => {
    const text = formatAppointments([
      {
        practiceName: "Praxis 1",
        start: "2026-12-17T07:00:00.000Z",
        url: "https://example.test/1",
      },
      {
        practiceName: "Praxis 2",
        start: "2026-12-18T09:30:00.000+01:00",
        url: "https://example.test/2",
      },
    ]);

    expect(text).toBe(
      [
        "📆 Free COVID-19 vaccination slots:",
        "Praxis 1: Thu 17 Dec, 08:00\nhttps://example.test/1",
        "Praxis 2: Fri 18 Dec, 09:30\nhttps://example.test/2",
      ].join("\n\n")
    );
  });
});
