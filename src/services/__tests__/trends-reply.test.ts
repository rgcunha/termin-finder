import { describe, expect, it } from "bun:test";
import type { Trends, VirusTrend } from "../trend";
import { toTrendsReply } from "../trends-reply";

// The real trends of 6 December 2026.
const trends: Trends = {
  viruses: [
    { virusId: "covid", trend: "rising", measuredOn: "2026-12-06" },
    { virusId: "flu", trend: "rising", measuredOn: "2026-12-06" },
    { virusId: "rsv", trend: "low", measuredOn: "2026-12-06" },
  ],
};
const now = new Date("2026-12-18T10:00:00+01:00");

function withCovid(covidTrend: Partial<VirusTrend>): Trends {
  const [covid, ...others] = trends.viruses;
  return { viruses: [{ ...covid, ...covidTrend }, ...others] };
}

describe("trends reply", () => {
  it("shows each trend with the date, the source and what insurance covers", () => {
    const { text } = toTrendsReply(trends, now);

    expect(text).toBe(
      [
        "🦠 Virus trends in Berlin's wastewater, measured up to Sun 6 Dec:",
        "• COVID-19: ↗ rising",
        "• Flu: ↗ rising",
        "• RSV: hardly detectable",
        "",
        "Source: Robert Koch Institute, AMELAG wastewater surveillance (CC BY 4.0): https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG",
        "Public insurance covers COVID-19 and RSV vaccination from 75, flu vaccination from 60, and all three for some people below: https://www.g-ba.de/richtlinien/60/",
      ].join("\n")
    );
  });

  it.each([
    ["falling", "↘ falling"],
    ["steady", "→ steady"],
    ["unknown", "no recent data"],
  ] as const)("shows %s as %s", (trend, label) => {
    const { text } = toTrendsReply(withCovid({ trend }), now);

    expect(text).toContain(`• COVID-19: ${label}`);
  });

  it("offers the same searches as /termin, whatever the trends", () => {
    const { buttons } = toTrendsReply(withCovid({ trend: "falling" }), now);

    expect(buttons).toEqual([
      { text: "🔎 Find a COVID-19 vaccination", action: "termin:covid" },
      { text: "🔎 Find a flu vaccination", action: "termin:flu" },
      { text: "🔎 Find an RSV vaccination", action: "termin:rsv" },
    ]);
  });

  it("shows no recent data for a virus measured more than 21 days ago", () => {
    const { text } = toTrendsReply(withCovid({ measuredOn: "2026-11-26" }), now);

    expect(text).toContain("• COVID-19: no recent data");
    expect(text).toContain("• Flu: ↗ rising");
  });

  it.each(["2026-12-18T00:30:00+01:00", "2026-12-18T23:30:00+01:00"])(
    "still shows a trend measured 21 days ago, at %s",
    (time) => {
      const { text } = toTrendsReply(withCovid({ measuredOn: "2026-11-27" }), new Date(time));

      expect(text).toContain("• COVID-19: ↗ rising");
    }
  );

  it("says when there are no trends yet, without buttons", () => {
    expect(toTrendsReply(null, now)).toEqual({
      text: "I don't have the virus trends yet. Please try again later.",
    });
  });
});
