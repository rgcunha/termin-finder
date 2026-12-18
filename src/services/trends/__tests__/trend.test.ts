import { describe, expect, it } from "bun:test";
import type { AmelagRow } from "../../../clients/amelag";
import { toTrends } from "../trend";

type SiteWeek = {
  site?: string;
  virusType?: AmelagRow["virusType"];
  isBelowLimit?: boolean;
  residents?: number;
  loadBefore: number;
  load: number;
  isLabChange?: boolean;
};

// One plant's SARS-CoV-2 rows: the smoothed curve every day from 29 Nov to 6 Dec, and a
// measurement on 6 Dec.
function toSiteRows({
  site = "Berlin Ruhleben",
  virusType = "SARS-CoV-2",
  isBelowLimit = false,
  residents = 1000,
  loadBefore,
  load,
  isLabChange = false,
}: SiteWeek): AmelagRow[] {
  const dates = ["2026-11-29", "2026-12-02", "2026-12-06"];
  const loads = [loadBefore, (loadBefore + load) / 2, load];
  return dates.map((date, index) => ({
    site,
    date,
    virusType,
    isMeasured: date === "2026-12-06",
    smoothedLoad: loads[index],
    residents,
    isLabChange: isLabChange && date === "2026-12-02",
    isBelowLimit,
  }));
}

function toVirusTrend(rows: AmelagRow[], virusId: string) {
  return toTrends(rows).viruses.find((virusTrend) => virusTrend.virusId === virusId);
}

function toCovidTrend(rows: AmelagRow[]) {
  return toVirusTrend(rows, "covid");
}

describe("COVID-19 trend", () => {
  it.each([
    [100, 125, "rising"],
    [100, 120, "rising"],
    [100, 119, "steady"],
    [100, 81, "steady"],
    [100, 80, "falling"],
    [100, 50, "falling"],
  ] as const)("compares %d a week before with %d as %s", (loadBefore, load, trend) => {
    const rows = toSiteRows({ loadBefore, load });

    expect(toCovidTrend(rows)).toEqual({ virusId: "covid", trend, measuredOn: "2026-12-06" });
  });

  it("weights each plant by the people connected to it", () => {
    const rows = [
      ...toSiteRows({ site: "Big", residents: 9000, loadBefore: 100, load: 150 }),
      ...toSiteRows({ site: "Small", residents: 1000, loadBefore: 100, load: 10 }),
    ];

    // (150 × 9000 + 10 × 1000) / (100 × 10000) = 1.36
    expect(toCovidTrend(rows)?.trend).toBe("rising");
  });

  it("leaves out a plant whose lab changed during the week", () => {
    const rows = [
      ...toSiteRows({ site: "Steady", loadBefore: 100, load: 100 }),
      ...toSiteRows({ site: "New lab", loadBefore: 100, load: 1000, isLabChange: true }),
    ];

    expect(toCovidTrend(rows)?.trend).toBe("steady");
  });

  it("leaves out a plant without a value a week before its latest measurement", () => {
    const rows = [
      ...toSiteRows({ site: "Steady", loadBefore: 100, load: 100 }),
      ...toSiteRows({ site: "Short", loadBefore: 100, load: 1000 }).slice(1),
    ];

    expect(toCovidTrend(rows)?.trend).toBe("steady");
  });

  it("takes the latest measurement, not the latest day of the curve", () => {
    const rows = toSiteRows({ loadBefore: 100, load: 100 });
    const lastRow = rows.at(-1) as AmelagRow;
    const laterCurve = { ...lastRow, date: "2026-12-09", isMeasured: false, smoothedLoad: 500 };

    expect(toCovidTrend([...rows, laterCurve])).toMatchObject({
      trend: "steady",
      measuredOn: "2026-12-06",
    });
  });

  it("leaves out a plant without a known population", () => {
    const rows = [
      ...toSiteRows({ site: "Steady", loadBefore: 100, load: 100 }),
      ...toSiteRows({ site: "Unknown", residents: Number.NaN, loadBefore: 100, load: 1000 }),
    ];

    expect(toCovidTrend(rows)?.trend).toBe("steady");
  });

  it("knows no trend without measurements", () => {
    const rows = toSiteRows({ loadBefore: 100, load: 100 }).map((row) => ({
      ...row,
      isMeasured: false,
    }));

    expect(toCovidTrend(rows)).toEqual({ virusId: "covid", trend: "unknown", measuredOn: null });
  });
});

describe("hardly detectable", () => {
  it("says so when at least half of the plants measure below the limit", () => {
    const rows = [
      ...toSiteRows({ site: "A", loadBefore: 100, load: 100, isBelowLimit: true }),
      ...toSiteRows({ site: "B", loadBefore: 100, load: 300 }),
    ];

    expect(toCovidTrend(rows)?.trend).toBe("low");
  });

  it("shows the trend when fewer than half of the plants are below the limit", () => {
    const rows = [
      ...toSiteRows({ site: "A", loadBefore: 100, load: 100, isBelowLimit: true }),
      ...toSiteRows({ site: "B", loadBefore: 100, load: 300 }),
      ...toSiteRows({ site: "C", loadBefore: 100, load: 300 }),
    ];

    expect(toCovidTrend(rows)?.trend).toBe("rising");
  });
});

describe("flu and RSV", () => {
  it("lists COVID-19, flu and RSV, in that order", () => {
    const virusIds = toTrends([]).viruses.map(({ virusId }) => virusId);

    expect(virusIds).toEqual(["covid", "flu", "rsv"]);
  });

  it.each([
    ["rising", "falling", "rising"],
    ["falling", "rising", "rising"],
    ["steady", "falling", "steady"],
    ["falling", "low", "falling"],
    ["low", "low", "low"],
  ] as const)("takes %s influenza A and %s influenza B as %s flu", (a, b, flu) => {
    const loads = { rising: 150, falling: 50, steady: 100, low: 100 };
    const rows = [
      ...toSiteRows({
        virusType: "Influenza A",
        loadBefore: 100,
        load: loads[a],
        isBelowLimit: a === "low",
      }),
      ...toSiteRows({
        virusType: "Influenza B",
        loadBefore: 100,
        load: loads[b],
        isBelowLimit: b === "low",
      }),
    ];

    expect(toVirusTrend(rows, "flu")?.trend).toBe(flu);
  });

  it("reads RSV from its combined type", () => {
    const rows = toSiteRows({ virusType: "RSV A/B", loadBefore: 100, load: 50 });

    expect(toVirusTrend(rows, "rsv")).toEqual({
      virusId: "rsv",
      trend: "falling",
      measuredOn: "2026-12-06",
    });
  });
});
