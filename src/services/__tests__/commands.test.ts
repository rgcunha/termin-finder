import { describe, expect, it, mock } from "bun:test";
import { createFakeRedis } from "../../clients/__tests__/fake-redis";
import { preventiveServices } from "../../config/preventive-services";
import type { Appointment } from "../appointment";
import createCommands from "../commands";
import { SearchPausedError } from "../slot";
import createWatchService from "../watch";

const chatId = "1";
const appointment: Appointment = {
  practiceName: "Praxis 1",
  slots: ["2026-12-17T08:00:00.000+01:00"],
  url: "https://example.test/1",
};

function setup(search: () => Promise<Appointment[]> = async () => []) {
  const searchAppointments = mock(search);
  const redis = createFakeRedis();
  const watchService = createWatchService({
    redisClient: redis.client,
    now: () => new Date("2026-12-16T09:00:00.000Z"),
  });
  const commands = createCommands({
    appointmentService: { searchAppointments, hasPractices: () => true },
    watchService,
    redisClient: redis.client,
  });
  return { commands, searchAppointments, watchService, redis };
}

describe("/start", () => {
  it("explains the commands without storing anything", async () => {
    const { commands, redis } = setup();

    expect(await commands.start()).toContain("/termin");
    expect(redis.values.size).toBe(0);
  });
});

describe("/termin", () => {
  it("replies with the slots found", async () => {
    const { commands } = setup(async () => [appointment]);

    const reply = await commands.termin(chatId);

    expect(reply).toContain("Praxis 1");
    expect(reply).toContain("https://example.test/1");
  });

  it("suggests /watch when there are no slots", async () => {
    const { commands } = setup();

    const reply = await commands.termin(chatId);

    expect(reply).toContain("No free slots");
    expect(reply).toContain("/watch");
  });

  it("allows one search per minute for each user", async () => {
    const { commands, searchAppointments, redis } = setup();

    await commands.termin(chatId);
    const reply = await commands.termin(chatId);
    expect(reply).toContain("once a minute");
    expect(searchAppointments).toHaveBeenCalledTimes(1);
    expect([...redis.ttls.values()]).toEqual([60]);

    await commands.termin("2");
    expect(searchAppointments).toHaveBeenCalledTimes(2);
  });

  it("links to Doctolib while searches are paused", async () => {
    const { commands } = setup(async () => {
      throw new SearchPausedError();
    });

    const reply = await commands.termin(chatId);

    expect(reply).toContain("paused");
    expect(reply).toContain(preventiveServices.covid.searchUrl);
  });

  it("links to Doctolib when the search fails", async () => {
    const { commands } = setup(async () => {
      throw new Error("timeout");
    });

    const reply = await commands.termin(chatId);

    expect(reply).toContain("didn't work");
    expect(reply).toContain(preventiveServices.covid.searchUrl);
  });
});

describe("/watch", () => {
  it("starts a watch and names its end date, without searching", async () => {
    const { commands, watchService, searchAppointments } = setup();

    const reply = await commands.watch(chatId);

    expect(reply).toContain("until Sat 19 Dec");
    expect(reply).toContain("9:00, 13:00 and 18:00");
    expect(await watchService.getWatches()).toHaveLength(1);
    expect(searchAppointments).not.toHaveBeenCalled();
  });
});

describe("/stop", () => {
  it("ends the watch", async () => {
    const { commands, watchService } = setup();
    await commands.watch(chatId);

    expect(await commands.stop(chatId)).toContain("deleted");
    expect(await watchService.getWatches()).toEqual([]);
  });
});
