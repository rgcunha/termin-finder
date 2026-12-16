import { describe, expect, it, mock } from "bun:test";
import type { AvailabilitySearchParams, AvailabilitySearchResults } from "../../clients/doctolib";
import type { Practice } from "../../config/practices";
import createAppointmentService from "../appointment";

const now = new Date("2026-12-16T09:00:00.000Z");

function practice(id: number): Practice {
  return {
    name: `Praxis ${id}`,
    purpose: "flu-vaccination",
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
  const service = createAppointmentService({
    doctolibClient: { searchAvailabilities },
    practices: Object.keys(replies).map((id) => practice(Number(id))),
    now: () => now,
  });
  return { service, searchAvailabilities };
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

  it("returns the earliest 3 slots across practices", async () => {
    const { service } = setup({
      1: results([["2026-12-18T08:00:00.000+01:00", "2026-12-18T09:00:00.000+01:00"]]),
      2: results([["2026-12-17T08:00:00.000+01:00", "2026-12-18T08:30:00.000+01:00"]]),
    });

    const appointments = await service.searchVaccinationAppointments();

    expect(appointments.map(({ start }) => start)).toEqual([
      "2026-12-17T08:00:00.000+01:00",
      "2026-12-18T08:00:00.000+01:00",
      "2026-12-18T08:30:00.000+01:00",
    ]);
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
});
