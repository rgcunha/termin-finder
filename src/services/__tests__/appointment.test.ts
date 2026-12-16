import { describe, expect, it, mock } from "bun:test";
import { createFakeRedis } from "../../clients/__tests__/fake-redis";
import {
  type AvailabilitySearchParams,
  type AvailabilitySearchResults,
  DoctolibBlockedError,
} from "../../clients/doctolib";
import type { Practice } from "../../config/practices";
import createAppointmentService, { SearchPausedError } from "../appointment";

const now = new Date("2026-12-16T09:00:00.000Z");

function practice(id: number): Practice {
  return {
    name: `Praxis ${id}`,
    purpose: "covid-vaccination",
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
  const service = createAppointmentService({
    doctolibClient: { searchAvailabilities },
    redisClient: redis.client,
    practices: Object.keys(replies).map((id) => practice(Number(id))),
    now: () => now,
  });
  return { service, searchAvailabilities, redis };
}

describe("searchVaccinationAppointments", () => {
  it("searches each practice from now on", async () => {
    const { service, searchAvailabilities } = setup({ 1: results([]), 2: results([]) });

    await service.searchVaccinationAppointments();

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

  it("skips days without slots", async () => {
    const { service } = setup({ 1: results([[], ["2026-12-17T08:00:00.000+01:00"]]) });

    expect(await service.searchVaccinationAppointments()).toEqual([
      {
        practiceName: "Praxis 1",
        start: "2026-12-17T08:00:00.000+01:00",
        url: "https://example.test/1",
      },
    ]);
  });

  it("returns the earliest slot of each practice, soonest first", async () => {
    const { service } = setup({
      1: results([["2026-12-18T09:00:00.000+01:00", "2026-12-18T08:00:00.000+01:00"]]),
      2: results([["2026-12-17T08:00:00.000+01:00", "2026-12-17T08:05:00.000+01:00"]]),
      3: results([]),
    });

    const appointments = await service.searchVaccinationAppointments();

    expect(appointments.map(({ practiceName, start }) => [practiceName, start])).toEqual([
      ["Praxis 2", "2026-12-17T08:00:00.000+01:00"],
      ["Praxis 1", "2026-12-18T08:00:00.000+01:00"],
    ]);
  });

  it("returns at most 3 practices", async () => {
    const day = results([["2026-12-17T08:00:00.000+01:00"]]);
    const { service } = setup({ 1: day, 2: day, 3: day, 4: day });

    expect(await service.searchVaccinationAppointments()).toHaveLength(3);
  });

  it("uses the next slot when the searched days are full", async () => {
    const { service } = setup({ 1: results([[], []], "2026-12-29T08:00:00.000+01:00") });

    const appointments = await service.searchVaccinationAppointments();

    expect(appointments.map(({ start }) => start)).toEqual(["2026-12-29T08:00:00.000+01:00"]);
  });

  it("survives one failing practice", async () => {
    const { service } = setup({
      1: new Error("timeout"),
      2: results([["2026-12-17T08:00:00.000+01:00"]]),
    });

    expect(await service.searchVaccinationAppointments()).toHaveLength(1);
  });

  it("fails when every practice fails, rather than reporting no slots", async () => {
    const { service } = setup({ 1: new Error("timeout"), 2: new Error("timeout") });

    await expect(service.searchVaccinationAppointments()).rejects.toThrow("every practice");
  });

  it("fails when no practices are configured", async () => {
    const { service } = setup({});

    await expect(service.searchVaccinationAppointments()).rejects.toThrow("No practices");
  });

  it("stops asking for 24 hours once Doctolib refuses a request", async () => {
    const { service, searchAvailabilities, redis } = setup({
      1: new DoctolibBlockedError(429),
      2: results([["2026-12-17T08:00:00.000+01:00"]]),
    });

    await expect(service.searchVaccinationAppointments()).rejects.toBeInstanceOf(SearchPausedError);
    await expect(service.searchVaccinationAppointments()).rejects.toBeInstanceOf(SearchPausedError);

    expect(searchAvailabilities).toHaveBeenCalledTimes(1);
    expect([...redis.ttls.values()]).toEqual([24 * 60 * 60]);
  });

  it("still returns slots found before Doctolib refused a request", async () => {
    const { service } = setup({
      1: results([["2026-12-17T08:00:00.000+01:00"]]),
      2: new DoctolibBlockedError(403),
    });

    expect(await service.searchVaccinationAppointments()).toHaveLength(1);
    await expect(service.searchVaccinationAppointments()).rejects.toBeInstanceOf(SearchPausedError);
  });
});
