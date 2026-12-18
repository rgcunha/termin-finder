import { describe, expect, it } from "bun:test";
import type { Trends } from "../trend";
import { toTrendsReply } from "../trends-reply";

const trends: Trends = {
  viruses: [{ virusId: "covid", trend: "rising", measuredOn: "2026-12-06" }],
};

describe("trends reply", () => {
  it("shows each trend with the date and the source", () => {
    const { text } = toTrendsReply(trends);

    expect(text).toBe(
      [
        "🦠 Virus trends in Berlin's wastewater, measured up to Sun 6 Dec:",
        "• COVID-19: ↗ rising",
        "",
        "Source: Robert Koch Institute, AMELAG wastewater surveillance (CC BY 4.0): https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG",
      ].join("\n")
    );
  });

  it.each([
    ["falling", "↘ falling"],
    ["steady", "→ steady"],
  ] as const)("shows %s as %s", (trend, label) => {
    const { text } = toTrendsReply({ viruses: [{ ...trends.viruses[0], trend }] });

    expect(text).toContain(`• COVID-19: ${label}`);
  });

  it("offers the same search as /termin, whatever the trend", () => {
    const { buttons } = toTrendsReply({ viruses: [{ ...trends.viruses[0], trend: "falling" }] });

    expect(buttons).toEqual([{ text: "🔎 Find a COVID-19 vaccination", action: "termin:covid" }]);
  });

  it("says when there are no trends yet, without buttons", () => {
    expect(toTrendsReply(null)).toEqual({
      text: "I don't have the virus trends yet. Please try again later.",
    });
  });
});
