import { describe, expect, it, mock } from "bun:test";
import { createFakeHealthProfile } from "../../clients/__tests__/fake-health-profile";
import { createFakeRedis } from "../../clients/__tests__/fake-redis";
import { preventiveServices, type ServiceId } from "../../config/preventive-services";
import type { Appointment } from "../appointment";
import createCheckups from "../checkups";
import createCommands from "../commands";
import { SearchPausedError } from "../slot";
import createWatchService from "../watch";

const chatId = "1";
const appointment: Appointment = {
  practiceName: "Praxis 1",
  slots: ["2026-12-17T08:00:00.000+01:00"],
  url: "https://example.test/1",
};

type SetupOptions = {
  search?: (serviceId: ServiceId) => Promise<Appointment[]>;
  hasPractices?: () => boolean;
};

function setup({ search = async () => [], hasPractices = () => true }: SetupOptions = {}) {
  const searchAppointments = mock(search);
  const redis = createFakeRedis();
  const watchService = createWatchService({
    redisClient: redis.client,
    now: () => new Date("2026-12-16T09:00:00.000Z"),
  });
  const healthProfile = createFakeHealthProfile();
  const checkups = createCheckups({ healthProfileClient: healthProfile.client });
  const commands = createCommands({
    appointmentService: { searchAppointments, hasPractices },
    watchService,
    redisClient: redis.client,
    checkups,
  });
  return { commands, searchAppointments, watchService, redis, healthProfile };
}

describe("/start", () => {
  it("explains the commands without storing anything", async () => {
    const { commands, redis } = setup();

    const { text } = await commands.start();

    expect(text).toContain("preventive check-ups and COVID-19 vaccinations");
    expect(text).toContain("/termin");
    expect(text).toContain("/watch");
    expect(text).toContain("/checkups");
    expect(text).toContain("/stop");
    expect(redis.values.size).toBe(0);
  });
});

describe("/termin", () => {
  it("lists the services without searching or starting the cooldown", async () => {
    const { commands, searchAppointments, redis } = setup();

    const { buttons } = await commands.termin();

    expect(buttons).toEqual([
      { text: "Skin cancer screening", action: "termin:skin" },
      { text: "General check-up", action: "termin:checkup" },
      { text: "Dentist check-up", action: "termin:dentist" },
      { text: "COVID-19 vaccination", action: "termin:covid" },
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

  it("links to Doctolib when the service has no practices yet", async () => {
    const { commands, searchAppointments, redis } = setup({ hasPractices: () => false });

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
  it("lists the services without starting a watch", async () => {
    const { commands, redis } = setup();

    const { buttons = [] } = await commands.watch();

    expect(buttons.map(({ action }) => action)).toEqual([
      "watch:skin",
      "watch:checkup",
      "watch:dentist",
      "watch:covid",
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
    const { commands, watchService } = setup({ hasPractices: () => false });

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
