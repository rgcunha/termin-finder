import { describe, expect, it, mock } from "bun:test";
import { createFakeRedis } from "../../../clients/__tests__/fake-redis";
import {
  type AvailabilitySearchParams,
  type AvailabilitySearchResults,
  DoctolibBlockedError,
} from "../../../clients/doctolib";
import type { Practice } from "../../../config/practices";
import type { ServiceId } from "../../../config/preventive-services";
import createAppointmentService from "../appointment";
import createSlotService, { SearchPausedError } from "../slot";

const now = new Date("2026-12-16T09:00:00.000Z");

function practice(id: number, serviceId: ServiceId = "skin"): Practice {
  return {
    serviceId,
    name: `Praxis ${id}`,
    practiceId: id,
    agendaIds: [id * 10],
    visitMotiveId: id * 100,
    bookingUrl: `https://example.test/${id}`,
  };
}

function results(days: string[][], nextSlot: string | null = null): AvailabilitySearchResults {
  return {
    availabilities: days.map((slots, i) => ({ date: `2026-12-${16 + i}`, slots })),
    total: days.flat().length,
    next_slot: nextSlot,
  };
}

function setup(replies: Record<number, AvailabilitySearchResults | Error>) {
  const searchAvailabilities = mock(async ({ practiceId }: AvailabilitySearchParams) => {
    const reply = replies[practiceId];
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const redis = createFakeRedis();
  const slotService = createSlotService({
    doctolibClient: { searchAvailabilities },
    redisClient: redis.client,
    now: () => now,
  });
  const service = createAppointmentService({
    slotService,
    practices: Object.keys(replies).map((id) => practice(Number(id))),
  });
  return { service, searchAvailabilities, redis };
}

describe("searchAppointments", () => {
  it("searches each practice from now on", async () => {
    const { service, searchAvailabilities } = setup({ 1: results([]), 2: results([]) });

    await service.searchAppointments("skin");

    expect(searchAvailabilities).toHaveBeenCalledTimes(2);
    expect(searchAvailabilities).toHaveBeenCalledWith({
      startDateTime: "2026-12-16T09:00:00.000Z",
      visitMotiveId: 100,
      agendaIds: [10],
      practiceId: 1,
      insuranceSector: "public",
      limit: 5,
    });
  });

  it("searches only the practices of the chosen service", async () => {
    const searchSlots = mock(async (_practice: Practice) => ["2026-12-17T08:00:00.000+01:00"]);
    const practices = [practice(1, "skin"), practice(2, "dentist"), practice(3, "skin")];
    const service = createAppointmentService({ slotService: { searchSlots }, practices });

    const appointments = await service.searchAppointments("dentist");

    expect(appointments.map(({ practiceName }) => practiceName)).toEqual(["Praxis 2"]);
    expect(searchSlots).toHaveBeenCalledTimes(1);
  });

  it("counts each service's practices", () => {
    const practices = [practice(1, "skin"), practice(2, "skin")];
    const service = createAppointmentService({ practices });

    expect(service.countPractices("skin")).toBe(2);
    expect(service.countPractices("dentist")).toBe(0);
  });

  it("skips days without slots", async () => {
    const { service } = setup({ 1: results([[], ["2026-12-17T08:00:00.000+01:00"]]) });

    expect(await service.searchAppointments("skin")).toEqual([
      {
        practiceName: "Praxis 1",
        slots: ["2026-12-17T08:00:00.000+01:00"],
        url: "https://example.test/1",
      },
    ]);
  });

  it("returns the practice with the earliest slot first", async () => {
    const { service } = setup({
      1: results([["2026-12-18T08:00:00.000+01:00"]]),
      2: results([["2026-12-17T08:00:00.000+01:00"]]),
      3: results([]),
    });

    const appointments = await service.searchAppointments("skin");

    expect(appointments.map(({ practiceName }) => practiceName)).toEqual(["Praxis 2", "Praxis 1"]);
  });

  it.each([
    [
      "the first and last of the first free day, and the first of the next free day",
      [[], ["17T08", "17T09", "17T10", "17T18"], [], ["19T09", "19T10"]],
      ["17T08", "17T18", "19T09"],
    ],
    [
      "the earliest others when only one day is free",
      [["17T08", "17T09", "17T10", "17T18"]],
      ["17T08", "17T09", "17T18"],
    ],
    [
      "the earliest others when the first day has one slot",
      [["17T08"], ["18T09", "18T10", "18T11"]],
      ["17T08", "18T09", "18T10"],
    ],
    ["all slots when there are fewer than 3", [["17T08"], ["18T09"]], ["17T08", "18T09"]],
  ])("picks %s", async (_what, days, expected) => {
    const toSlot = (short: string) => `2026-12-${short}:00:00.000+01:00`;
    const { service } = setup({ 1: results(days.map((day) => day.map(toSlot))) });

    const [appointment] = await service.searchAppointments("skin");

    expect(appointment.slots).toEqual(expected.map(toSlot));
  });

  it("returns at most 3 practices", async () => {
    const searchResults = results([["2026-12-17T08:00:00.000+01:00"]]);
    const { service } = setup({
      1: searchResults,
      2: searchResults,
      3: searchResults,
      4: searchResults,
    });

    expect(await service.searchAppointments("skin")).toHaveLength(3);
  });

  it("searches again from the next free slot when the first days are full", async () => {
    const { service, searchAvailabilities } = setup({
      1: results([["2027-01-05T08:45:00.000+01:00", "2027-01-05T11:00:00.000+01:00"]]),
    });
    searchAvailabilities.mockImplementationOnce(async () =>
      results([[], []], "2027-01-05T08:45:00.000+01:00")
    );

    const [appointment] = await service.searchAppointments("skin");

    expect(searchAvailabilities.mock.calls.map(([params]) => params.startDateTime)).toEqual([
      "2026-12-16T09:00:00.000Z",
      "2027-01-05T07:45:00.000Z",
    ]);
    expect(appointment.slots).toEqual([
      "2027-01-05T08:45:00.000+01:00",
      "2027-01-05T11:00:00.000+01:00",
    ]);
  });

  it("falls back to the next free slot and searches at most twice", async () => {
    const { service, searchAvailabilities } = setup({
      1: results([[], []], "2027-01-05T08:45:00.000+01:00"),
    });

    const [appointment] = await service.searchAppointments("skin");

    expect(searchAvailabilities).toHaveBeenCalledTimes(2);
    expect(appointment.slots).toEqual(["2027-01-05T08:45:00.000+01:00"]);
  });

  it.each([new Error("timeout"), new DoctolibBlockedError(429)])(
    "keeps the next free slot when the second request fails: %p",
    async (error) => {
      const { service, searchAvailabilities } = setup({ 1: error });
      searchAvailabilities.mockImplementationOnce(async () =>
        results([[], []], "2027-01-05T08:45:00.000+01:00")
      );

      const [appointment] = await service.searchAppointments("skin");

      expect(appointment.slots).toEqual(["2027-01-05T08:45:00.000+01:00"]);
    }
  );

  it("survives one failing practice", async () => {
    const { service } = setup({
      1: new Error("timeout"),
      2: results([["2026-12-17T08:00:00.000+01:00"]]),
    });

    expect(await service.searchAppointments("skin")).toHaveLength(1);
  });

  it("fails when nothing was found and a practice failed, rather than reporting no slots", async () => {
    const { service } = setup({ 1: new Error("timeout"), 2: results([]) });

    await expect(service.searchAppointments("skin")).rejects.toThrow("1 of 2 practices");
  });

  it("stops a running search when another one was refused", async () => {
    const { service, searchAvailabilities, redis } = setup({ 1: results([]), 2: results([]) });
    searchAvailabilities.mockImplementationOnce(async () => {
      await redis.client.setKey("termin-finder:search-paused", true, 60);
      return results([]);
    });

    await expect(service.searchAppointments("skin")).rejects.toBeInstanceOf(SearchPausedError);
    expect(searchAvailabilities).toHaveBeenCalledTimes(1);
  });

  it("fails when every practice fails, rather than reporting no slots", async () => {
    const { service } = setup({ 1: new Error("timeout"), 2: new Error("timeout") });

    await expect(service.searchAppointments("skin")).rejects.toThrow("2 of 2 practices");
  });

  it("fails when no practices are configured", async () => {
    const { service } = setup({});

    await expect(service.searchAppointments("skin")).rejects.toThrow("No practices");
  });

  it("stops asking for 24 hours once Doctolib refuses a request", async () => {
    const { service, searchAvailabilities, redis } = setup({
      1: new DoctolibBlockedError(429),
      2: results([["2026-12-17T08:00:00.000+01:00"]]),
    });

    await expect(service.searchAppointments("skin")).rejects.toBeInstanceOf(SearchPausedError);
    await expect(service.searchAppointments("skin")).rejects.toBeInstanceOf(SearchPausedError);

    expect(searchAvailabilities).toHaveBeenCalledTimes(1);
    expect([...redis.ttls.values()]).toEqual([24 * 60 * 60]);
  });

  it("still returns slots found before Doctolib refused a request", async () => {
    const { service } = setup({
      1: results([["2026-12-17T08:00:00.000+01:00"]]),
      2: new DoctolibBlockedError(403),
    });

    expect(await service.searchAppointments("skin")).toHaveLength(1);
    await expect(service.searchAppointments("skin")).rejects.toBeInstanceOf(SearchPausedError);
  });
});
