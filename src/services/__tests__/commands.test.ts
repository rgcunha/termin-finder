import { describe, expect, it, mock } from "bun:test";
import { createFakeRedis } from "../../clients/__tests__/fake-redis";
import { SEARCH_URL } from "../../config/practices";
import { type Appointment, SearchPausedError } from "../appointment";
import createCommands from "../commands";

const user = { id: "1", chatId: "10" };
const appointment: Appointment = {
  practiceName: "Praxis 1",
  start: "2026-12-17T08:00:00.000+01:00",
  url: "https://example.test/1",
};

function setup(search: () => Promise<Appointment[]> = async () => []) {
  const searchVaccinationAppointments = mock(search);
  const redis = createFakeRedis();
  const commands = createCommands({
    appointmentService: { searchVaccinationAppointments },
    redisClient: redis.client,
  });
  return { commands, searchVaccinationAppointments, redis };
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

    const reply = await commands.termin(user);

    expect(reply).toContain("Praxis 1");
    expect(reply).toContain("https://example.test/1");
  });

  it("says so when there are no slots", async () => {
    const { commands } = setup();

    expect(await commands.termin(user)).toContain("No free slots");
  });

  it("allows one search per minute for each user", async () => {
    const { commands, searchVaccinationAppointments, redis } = setup();

    await commands.termin(user);
    const reply = await commands.termin(user);
    expect(reply).toContain("once a minute");
    expect(searchVaccinationAppointments).toHaveBeenCalledTimes(1);
    expect([...redis.ttls.values()]).toEqual([60]);

    await commands.termin({ id: "2", chatId: "20" });
    expect(searchVaccinationAppointments).toHaveBeenCalledTimes(2);
  });

  it("links to Doctolib while searches are paused", async () => {
    const { commands } = setup(async () => {
      throw new SearchPausedError();
    });

    const reply = await commands.termin(user);

    expect(reply).toContain("paused");
    expect(reply).toContain(SEARCH_URL);
  });

  it("links to Doctolib when the search fails", async () => {
    const { commands } = setup(async () => {
      throw new Error("timeout");
    });

    const reply = await commands.termin(user);

    expect(reply).toContain("didn't work");
    expect(reply).toContain(SEARCH_URL);
  });
});
