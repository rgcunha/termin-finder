import { describe, expect, it } from "bun:test";
import { toAmelagRows } from "../amelag";

// Cut from the real file of 18 December 2026: Berlin from 15 November, one other plant, and the
// combined "Influenza A+B" type, which the bot doesn't use.
const fixtureLines = (await Bun.file(`${import.meta.dir}/fixtures/amelag.tsv`).text()).split("\n");

describe("AMELAG rows", () => {
  it("keeps Berlin's rows of the four virus types", async () => {
    const amelagRows = await toAmelagRows(fixtureLines, "2026-11-15");

    expect(new Set(amelagRows.map((row) => row.site))).toEqual(
      new Set(["Berlin Ruhleben", "Berlin Schönerlinde", "Berlin Waßmannsdorf"])
    );
    expect(new Set(amelagRows.map((row) => row.virusType))).toEqual(
      new Set(["SARS-CoV-2", "Influenza A", "Influenza B", "RSV A/B"])
    );
  });

  it("reads a measured day and a day with only the smoothed curve", async () => {
    const amelagRows = await toAmelagRows(fixtureLines, "2026-12-05");
    const findRow = (date: string) =>
      amelagRows.find(
        (row) =>
          row.site === "Berlin Ruhleben" && row.virusType === "SARS-CoV-2" && row.date === date
      );

    expect(findRow("2026-12-06")).toEqual({
      site: "Berlin Ruhleben",
      date: "2026-12-06",
      virusType: "SARS-CoV-2",
      isMeasured: true,
      smoothedLoad: 534786.1664809386,
      residents: 1639198,
      isLabChange: false,
      isBelowLimit: false,
    });
    expect(findRow("2026-12-05")).toMatchObject({ isMeasured: false, isBelowLimit: false });
  });

  it("leaves out rows before the given date", async () => {
    const amelagRows = await toAmelagRows(fixtureLines, "2026-12-06");

    expect(amelagRows.every((row) => row.date === "2026-12-06")).toBe(true);
    expect(amelagRows).toHaveLength(12);
  });

  it("finds columns by name, whatever their order", async () => {
    const lines = [
      "typ\tunter_bg\tlaborwechsel\teinwohner\tvorhersage\tviruslast\tdatum\tbundesland\tstandort\textra",
      "RSV A/B\tja\tnein\t650000\t12.5\t10\t2026-12-02\tBE\tBerlin Waßmannsdorf\tx",
    ];

    const amelagRows = await toAmelagRows(lines, "2026-12-01");

    expect(amelagRows).toEqual([
      {
        site: "Berlin Waßmannsdorf",
        date: "2026-12-02",
        virusType: "RSV A/B",
        isMeasured: true,
        smoothedLoad: 12.5,
        residents: 650000,
        isLabChange: false,
        isBelowLimit: true,
      },
    ]);
  });

  it("fails when a column is missing", async () => {
    const lines = ["standort\tbundesland\tdatum", "Berlin Ruhleben\tBE\t2026-12-02"];

    expect(toAmelagRows(lines, "2026-12-01")).rejects.toThrow('no column "viruslast"');
  });
});
