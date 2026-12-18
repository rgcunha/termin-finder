import { afterEach, describe, expect, it } from "bun:test";
import createClient, { toAmelagRows } from "../amelag";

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

    await expect(toAmelagRows(lines, "2026-12-01")).rejects.toThrow('no column "viruslast"');
  });
});

// Sends the file in small chunks, so that lines are split between chunks as on a slow network.
function serve(status = 200) {
  const fileBytes = new TextEncoder().encode(fixtureLines.join("\n"));
  const chunkSize = 1000;
  const userAgents: (string | null)[] = [];
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      userAgents.push(request.headers.get("user-agent"));
      const stream = new ReadableStream({
        start(controller) {
          for (let start = 0; start < fileBytes.length; start += chunkSize) {
            controller.enqueue(fileBytes.slice(start, start + chunkSize));
          }
          controller.close();
        },
      });
      return new Response(status === 200 ? stream : "Unavailable", { status });
    },
  });
  servers.push(server);
  return { url: `http://localhost:${server.port}/amelag.tsv`, userAgents };
}

const servers: ReturnType<typeof Bun.serve>[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

describe("AMELAG download", () => {
  it("streams the file and keeps the same rows as reading it at once", async () => {
    const { url, userAgents } = serve();

    const amelagRows = await createClient({ url }).getBerlinRows("2026-11-29");

    expect(amelagRows).toEqual(await toAmelagRows(fixtureLines, "2026-11-29"));
    expect(userAgents).toEqual(["termin-finder-bot"]);
  });

  it("fails with the status when the file can't be downloaded", async () => {
    const { url } = serve(503);

    await expect(createClient({ url }).getBerlinRows("2026-11-29")).rejects.toThrow(
      "AMELAG download failed with status 503"
    );
  });
});
