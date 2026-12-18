import { describe, expect, it, mock } from "bun:test";
import { createFakeRedis } from "../../../clients/__tests__/fake-redis";
import { toAmelagRows } from "../../../clients/amelag";
import createTrendService from "..";

const fixtureLines = (
  await Bun.file(`${import.meta.dir}/../../../clients/__tests__/fixtures/amelag.tsv`).text()
).split("\n");

function setup() {
  const redis = createFakeRedis();
  const amelagClient = {
    getBerlinRows: mock(async (since: string) => toAmelagRows(fixtureLines, since)),
  };
  const now = () => new Date("2026-12-18T07:00:00+01:00");
  const trendService = createTrendService({ amelagClient, redisClient: redis.client, now });
  return { trendService, amelagClient, redis };
}

describe("trend service", () => {
  it("has no trends before the first update", async () => {
    const { trendService } = setup();

    expect(await trendService.getTrends()).toBeNull();
  });

  it("stores the trends of the last 5 weeks for 8 days", async () => {
    const { trendService, amelagClient, redis } = setup();

    await trendService.updateTrends();

    expect(amelagClient.getBerlinRows).toHaveBeenCalledWith("2026-11-13");
    expect(redis.ttls.get("termin-finder:trends")).toBe(8 * 24 * 60 * 60);
    // The real data of 6 Dec 2026: SARS-CoV-2 rose about 1.9 times in a week, influenza A
    // about 1.4 times while B stayed below the limit, and RSV stayed below the limit.
    expect(await trendService.getTrends()).toEqual({
      viruses: [
        { virusId: "covid", trend: "rising", measuredOn: "2026-12-06" },
        { virusId: "flu", trend: "rising", measuredOn: "2026-12-06" },
        { virusId: "rsv", trend: "low", measuredOn: "2026-12-06" },
      ],
    });
  });

  it("keeps the trends stored before when the download fails", async () => {
    const { trendService, amelagClient } = setup();
    await trendService.updateTrends();
    const storedTrends = await trendService.getTrends();
    amelagClient.getBerlinRows.mockImplementation(async () => {
      throw new Error("AMELAG download failed with status 503");
    });

    await expect(trendService.updateTrends()).rejects.toThrow("503");
    expect(storedTrends).not.toBeNull();
    expect(await trendService.getTrends()).toEqual(storedTrends);
  });
});
