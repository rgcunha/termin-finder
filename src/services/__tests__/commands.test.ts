import { describe, expect, it, mock } from "bun:test";
import { createFakeHealthProfile } from "../../clients/__tests__/fake-health-profile";
import { createFakeRedis } from "../../clients/__tests__/fake-redis";
import { preventiveServices, type ServiceId } from "../../config/preventive-services";
import type { Appointment } from "../appointments/appointment";
import { SearchPausedError } from "../appointments/slot";
import createWatchService from "../appointments/watch";
import createCheckups from "../checkups";
import createCommands from "../commands";
import type { Trends } from "../trends/trend";

const chatId = "1";
const appointment: Appointment = {
  practiceName: "Praxis 1",
  slots: ["2026-12-17T08:00:00.000+01:00"],
  url: "https://example.test/1",
};

type SetupOptions = {
  search?: (serviceId: ServiceId) => Promise<Appointment[]>;
  countPractices?: (serviceId: ServiceId) => number;
  trends?: Trends | null;
};

function setup({
  search = async () => [],
  countPractices = () => 1,
  trends = null,
}: SetupOptions = {}) {
  const searchAppointments = mock(search);
  const redis = createFakeRedis();
  const watchService = createWatchService({
    redisClient: redis.client,
    now: () => new Date("2026-12-16T09:00:00.000Z"),
  });
  const healthProfile = createFakeHealthProfile();
  const checkups = createCheckups({ healthProfileClient: healthProfile.client });
  const commands = createCommands({
    appointmentService: { searchAppointments, countPractices },
    watchService,
    redisClient: redis.client,
    checkups,
    trendService: { getTrends: async () => trends },
    now: () => new Date("2026-12-18T10:00:00+01:00"),
  });
  return { commands, searchAppointments, watchService, redis, healthProfile };
}

describe("/start", () => {
  it("explains the commands without storing anything", async () => {
    const { commands, redis } = setup();

    const { text } = await commands.start();

    expect(text).toContain("preventive check-ups and vaccinations");
    expect(text).toContain("/termin");
    expect(text).toContain("/watch");
    expect(text).toContain("/checkups");
    expect(text).toContain("/trends");
    expect(text).toContain("/stop");
    expect(redis.values.size).toBe(0);
  });
});

describe("/termin", () => {
  it("lists check-ups, then vaccinations, each with its practices, without searching", async () => {
    const practiceCounts: Partial<Record<ServiceId, number>> = { skin: 2, covid: 1 };
    const { commands, searchAppointments, redis } = setup({
      countPractices: (serviceId) => practiceCounts[serviceId] ?? 0,
    });

    const { buttons } = await commands.termin();

    expect(buttons).toEqual([
      { text: "Skin cancer screening · 2 practices", action: "termin:skin" },
      { text: "General check-up · Doctolib link", action: "termin:checkup" },
      { text: "Dentist check-up · Doctolib link", action: "termin:dentist" },
      { text: "COVID-19 vaccination · 1 practice", action: "termin:covid" },
      { text: "Flu vaccination · Doctolib link", action: "termin:flu" },
      { text: "RSV vaccination · Doctolib link", action: "termin:rsv" },
    ]);
    expect(searchAppointments).not.toHaveBeenCalled();
    expect(redis.values.size).toBe(0);
  });
});

describe("choosing a service in /termin", () => {
  it("replies with the slots found for that service", async () => {
    const { commands, searchAppointments } = setup({ search: async () => [appointment] });

    const { text } = await commands.search(chatId, "skin");

    expect(searchAppointments.mock.calls).toEqual([["skin"]]);
    expect(text).toContain("Skin cancer screening");
    expect(text).toContain("Praxis 1");
    expect(text).toContain("https://example.test/1");
  });

  it("offers to keep looking when there are no slots", async () => {
    const { commands } = setup();

    const { text, buttons } = await commands.search(chatId, "skin");

    expect(text).toContain("Skin cancer screening: no free slots");
    expect(buttons).toEqual([{ text: "Keep looking for 3 days", action: "watch:skin" }]);
  });

  it.each(["flu", "rsv"] as const)(
    "links to a Doctolib search in Berlin for %s",
    async (serviceId) => {
      const { commands, searchAppointments } = setup({ countPractices: () => 0 });

      const { text } = await commands.search(chatId, serviceId);

      expect(text).toBe(
        `${preventiveServices[serviceId].name}: I don't know any practices for this yet. You can look on Doctolib: ${preventiveServices[serviceId].searchUrl}`
      );
      expect(searchAppointments).not.toHaveBeenCalled();
    }
  );

  it("searches Berlin in every Doctolib link", () => {
    const searchUrls = Object.values(preventiveServices).map(({ searchUrl }) => searchUrl);

    expect(searchUrls.every((searchUrl) => /\/berlin\b|location=berlin\b/.test(searchUrl))).toBe(
      true
    );
  });

  it("links to Doctolib when the service has no practices yet", async () => {
    const { commands, searchAppointments, redis } = setup({ countPractices: () => 0 });

    const { text } = await commands.search(chatId, "dentist");

    expect(text).toContain("Dentist check-up");
    expect(text).toContain(preventiveServices.dentist.searchUrl);
    expect(searchAppointments).not.toHaveBeenCalled();
    expect(redis.values.size).toBe(0);
  });

  it("allows one search per minute for each user, across services", async () => {
    const { commands, searchAppointments, redis } = setup();

    await commands.search(chatId, "skin");
    const { text } = await commands.search(chatId, "dentist");
    expect(text).toContain("once a minute");
    expect(searchAppointments).toHaveBeenCalledTimes(1);
    expect([...redis.ttls.values()]).toEqual([60]);

    await commands.search("2", "skin");
    expect(searchAppointments).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["are paused", new SearchPausedError(), "paused"],
    ["fail", new Error("timeout"), "didn't work"],
  ])("links to the service on Doctolib when searches %s", async (_when, error, expected) => {
    const { commands } = setup({
      search: async () => {
        throw error;
      },
    });

    const { text } = await commands.search(chatId, "skin");

    expect(text).toContain(expected);
    expect(text).toContain(preventiveServices.skin.searchUrl);
  });
});

describe("/watch", () => {
  it("lists only the services with practices, without starting a watch", async () => {
    const { commands, redis } = setup({
      countPractices: (serviceId) => (["skin", "covid"].includes(serviceId) ? 2 : 0),
    });

    const { buttons = [] } = await commands.watch();

    expect(buttons).toEqual([
      { text: "Skin cancer screening", action: "watch:skin" },
      { text: "COVID-19 vaccination", action: "watch:covid" },
    ]);
    expect(redis.values.size).toBe(0);
  });
});

describe("choosing a service in /watch", () => {
  it("starts a watch and names its service and end date, without searching", async () => {
    const { commands, watchService, searchAppointments } = setup();

    const { text } = await commands.startWatch(chatId, "skin");

    expect(text).toContain("Skin cancer screening");
    expect(text).toContain("until Sat 19 Dec");
    expect(text).toContain("9:00, 13:00 and 18:00");
    expect(await watchService.getWatches()).toMatchObject([{ chatId, serviceId: "skin" }]);
    expect(searchAppointments).not.toHaveBeenCalled();
  });

  it("links to Doctolib when the service has no practices yet", async () => {
    const { commands, watchService } = setup({ countPractices: () => 0 });

    const { text } = await commands.startWatch(chatId, "dentist");

    expect(text).toContain(preventiveServices.dentist.searchUrl);
    expect(await watchService.getWatches()).toEqual([]);
  });

  it("ends the watch for one service only", async () => {
    const { commands, watchService } = setup();
    await commands.startWatch(chatId, "skin");
    await commands.startWatch(chatId, "dentist");

    const { text } = await commands.stopWatch(chatId, "skin");

    expect(text).toContain("Skin cancer screening");
    expect(await watchService.getWatches()).toMatchObject([{ serviceId: "dentist" }]);
  });
});

describe("/stop", () => {
  it("ends every watch", async () => {
    const { commands, watchService } = setup();
    await watchService.startWatch(chatId, "skin");
    await watchService.startWatch(chatId, "dentist");

    expect((await commands.stop(chatId)).text).toContain("deleted");
    expect(await watchService.getWatches()).toEqual([]);
  });

  it("deletes the check-up answers", async () => {
    const { commands, healthProfile } = setup();
    healthProfile.profiles.set(chatId, { ageGroup: "35-59", lastCheckups: { skin: "2025" } });

    const { text } = await commands.stop(chatId);

    expect(text).toBe("Stopped. I no longer check for you, and your data is deleted.");
    expect(healthProfile.profiles.size).toBe(0);
  });

  it("still ends every watch when the answers can't be deleted, and says so", async () => {
    const { commands, watchService, healthProfile } = setup();
    await watchService.startWatch(chatId, "skin");
    healthProfile.profiles.set(chatId, { ageGroup: "35-59", lastCheckups: {} });
    healthProfile.state.isDown = true;

    const { text } = await commands.stop(chatId);

    expect(text).toBe(
      "I've stopped checking for you, but I couldn't delete your check-up answers. Please send /stop again later."
    );
    expect(await watchService.getWatches()).toEqual([]);
  });
});

describe("/trends", () => {
  it("shows the stored trends with a search for each vaccination", async () => {
    const trends: Trends = {
      viruses: [{ virusId: "covid", trend: "rising", measuredOn: "2026-12-06" }],
    };
    const { commands, redis } = setup({ trends });

    const { text, buttons } = await commands.trends();

    expect(text).toContain("• COVID-19: ↗ rising");
    expect(buttons).toEqual([{ text: "🔎 Find a COVID-19 vaccination", action: "termin:covid" }]);
    expect(redis.values.size).toBe(0);
  });

  it("says when there are no trends yet", async () => {
    const { commands } = setup();

    expect(await commands.trends()).toEqual({
      text: "I don't have the virus trends yet. Please try again later.",
    });
  });
});
