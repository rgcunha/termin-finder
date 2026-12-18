import { describe, expect, it, mock } from "bun:test";
import type Queue from "bull";
import { createFakeRedis } from "../../../clients/__tests__/fake-redis";
import type { ServiceId } from "../../../config/preventive-services";
import type { Appointment } from "../../../services/appointments/appointment";
import { SearchPausedError } from "../../../services/appointments/slot";
import createWatchService from "../../../services/appointments/watch";
import createAppointmentSearchProcessor from "../appointment-search";

const job = { id: "1" } as Queue.Job;
const appointment: Appointment = {
  practiceName: "Praxis 1",
  slots: ["2026-12-20T08:00:00.000+01:00"],
  url: "https://example.test/1",
};

// Starts one watch per user and service at `startedAt`; jobs run at whatever time `clock.now` is set to.
async function setup({
  search = async () => [],
  chatIds = ["1"],
  serviceIds = ["skin"],
  startedAt = "2026-12-16T09:00:00.000Z",
}: {
  search?: (serviceId: ServiceId) => Promise<Appointment[]>;
  chatIds?: string[];
  serviceIds?: ServiceId[];
  startedAt?: string;
}) {
  const clock = { now: new Date(startedAt) };
  const now = () => clock.now;
  const watchService = createWatchService({ redisClient: createFakeRedis().client, now });
  for (const chatId of chatIds) {
    for (const serviceId of serviceIds) await watchService.startWatch(chatId, serviceId);
  }

  const searchAppointments = mock(search);
  const sendSlots = mock(
    async (_chatId: string, _serviceId: ServiceId, _appointments: Appointment[]) => {}
  );
  const askToWatchAgain = mock(async (_chatId: string, _serviceId: ServiceId) => {});
  const processor = createAppointmentSearchProcessor({
    appointmentService: { searchAppointments },
    watchService,
    sendSlots,
    askToWatchAgain,
    now,
  });

  async function runAt(time: string) {
    clock.now = new Date(time);
    await processor.execute(job);
  }

  return { runAt, watchService, searchAppointments, sendSlots, askToWatchAgain };
}

describe("appointment search processor", () => {
  it("doesn't search when nobody is watching", async () => {
    const { runAt, searchAppointments } = await setup({ chatIds: [] });

    await runAt("2026-12-17T07:00:00.000Z");

    expect(searchAppointments).not.toHaveBeenCalled();
  });

  it("searches once for all watchers, messages each and keeps watching", async () => {
    const { runAt, watchService, searchAppointments, sendSlots } = await setup({
      search: async () => [appointment],
      chatIds: ["1", "2"],
    });

    await runAt("2026-12-17T08:00:00.000Z");

    expect(searchAppointments).toHaveBeenCalledTimes(1);
    expect(sendSlots.mock.calls.map(([chatId]) => chatId)).toEqual(["1", "2"]);
    expect(sendSlots.mock.calls[0]).toEqual(["1", "skin", [appointment]]);
    expect(await watchService.getWatches()).toHaveLength(2);
  });

  it("searches each watched service once, one after the other", async () => {
    let running = 0;
    let maxRunning = 0;
    const { runAt, searchAppointments, sendSlots } = await setup({
      search: async (serviceId) => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await Bun.sleep(1);
        running -= 1;
        return serviceId === "skin" ? [appointment] : [];
      },
      chatIds: ["1", "2"],
      serviceIds: ["skin", "dentist"],
    });

    await runAt("2026-12-17T08:00:00.000Z");

    expect(maxRunning).toBe(1);
    expect(searchAppointments.mock.calls).toEqual([["skin"], ["dentist"]]);
    expect(sendSlots.mock.calls.map(([chatId, serviceId]) => [chatId, serviceId])).toEqual([
      ["1", "skin"],
      ["2", "skin"],
    ]);
  });

  it("still checks the other services when one search fails", async () => {
    const { runAt, sendSlots } = await setup({
      search: async (serviceId) => {
        if (serviceId === "skin") throw new Error("timeout");
        return [appointment];
      },
      serviceIds: ["skin", "dentist"],
    });

    await runAt("2026-12-17T08:00:00.000Z");

    expect(sendSlots.mock.calls).toEqual([["1", "dentist", [appointment]]]);
  });

  it("only messages again when there are new slots", async () => {
    let slot = "2026-12-20T08:00:00.000+01:00";
    const { runAt, sendSlots } = await setup({
      search: async () => [{ ...appointment, slots: [slot] }],
    });

    await runAt("2026-12-17T08:00:00.000Z");
    await runAt("2026-12-17T12:00:00.000Z");
    expect(sendSlots).toHaveBeenCalledTimes(1);

    slot = "2026-12-18T08:00:00.000+01:00";
    await runAt("2026-12-17T17:00:00.000Z");
    expect(sendSlots).toHaveBeenCalledTimes(2);
  });

  it("sends the full list and marks the new slots, except in the first message", async () => {
    const otherAppointment = { ...appointment, url: "https://example.test/2" };
    const newSlot = "2026-12-21T08:00:00.000+01:00";
    const longerAppointment = { ...appointment, slots: [...appointment.slots, newSlot] };
    let appointments = [appointment, otherAppointment];
    const { runAt, sendSlots } = await setup({ search: async () => appointments });

    await runAt("2026-12-17T08:00:00.000Z");
    appointments = [longerAppointment, otherAppointment];
    await runAt("2026-12-17T12:00:00.000Z");

    expect(sendSlots.mock.calls).toEqual([
      ["1", "skin", [appointment, otherAppointment]],
      [
        "1",
        "skin",
        [
          { ...longerAppointment, newSlots: [newSlot] },
          { ...otherAppointment, newSlots: [] },
        ],
      ],
    ]);
  });

  it("stays quiet when slots only disappear and come back", async () => {
    const otherAppointment = {
      ...appointment,
      practiceName: "Praxis 2",
      url: "https://example.test/2",
    };
    let appointments = [appointment, otherAppointment];
    const { runAt, sendSlots } = await setup({ search: async () => appointments });

    await runAt("2026-12-17T08:00:00.000Z");
    appointments = [appointment];
    await runAt("2026-12-17T12:00:00.000Z");
    appointments = [appointment, otherAppointment];
    await runAt("2026-12-17T17:00:00.000Z");

    expect(sendSlots).toHaveBeenCalledTimes(1);
  });

  it("asks to watch again after 3 days, also when slots were found", async () => {
    const { runAt, watchService, askToWatchAgain } = await setup({
      search: async () => [appointment],
    });

    await runAt("2026-12-17T08:00:00.000Z");
    await runAt("2026-12-19T12:00:00.000Z");

    expect(askToWatchAgain.mock.calls).toEqual([["1", "skin"]]);
    expect(await watchService.getWatches()).toEqual([]);
  });

  it("doesn't message a user who stops during the search", async () => {
    const stopDuringSearch = { run: async () => {} };
    const { runAt, watchService, sendSlots } = await setup({
      search: async () => {
        await stopDuringSearch.run();
        return [appointment];
      },
    });
    stopDuringSearch.run = () => watchService.stopWatches("1");

    await runAt("2026-12-17T08:00:00.000Z");

    expect(sendSlots).not.toHaveBeenCalled();
    expect(await watchService.getWatches()).toEqual([]);
  });

  it("stays quiet and keeps watching when there are no slots", async () => {
    const { runAt, watchService, sendSlots } = await setup({});

    await runAt("2026-12-17T07:00:00.000Z");

    expect(sendSlots).not.toHaveBeenCalled();
    expect(await watchService.getWatches()).toHaveLength(1);
  });

  it.each([
    ["in the morning", "2026-12-16T07:30:00.000Z"],
    ["between two runs", "2026-12-16T10:00:00.000Z"],
    ["in the evening", "2026-12-16T21:00:00.000Z"],
  ])(
    "searches 9 times for a watch started %s, then asks to watch again",
    async (_when, startedAt) => {
      const { runAt, watchService, searchAppointments, sendSlots, askToWatchAgain } = await setup({
        startedAt,
      });

      for (let day = 16; day <= 22; day++) {
        // 9:00, 13:00 and 18:00 in Berlin.
        for (const hour of ["08", "12", "17"]) {
          const time = `2026-12-${day}T${hour}:00:00.000Z`;
          if (time > startedAt) await runAt(time);
        }
      }

      expect(searchAppointments).toHaveBeenCalledTimes(9);
      expect(sendSlots).not.toHaveBeenCalled();
      expect(askToWatchAgain.mock.calls).toEqual([["1", "skin"]]);
      expect(await watchService.getWatches()).toEqual([]);
    }
  );

  it("ends a finished watch without searching", async () => {
    const { runAt, searchAppointments, askToWatchAgain } = await setup({});

    await runAt("2026-12-19T12:00:00.000Z");

    expect(searchAppointments).not.toHaveBeenCalled();
    expect(askToWatchAgain).toHaveBeenCalledTimes(1);
  });

  it.each([new SearchPausedError(), new Error("timeout")])(
    "keeps watching when the search fails: %p",
    async (error) => {
      const { runAt, watchService, sendSlots } = await setup({
        search: async () => {
          throw error;
        },
      });

      await runAt("2026-12-17T08:00:00.000Z");

      expect(sendSlots).not.toHaveBeenCalled();
      expect(await watchService.getWatches()).toHaveLength(1);
    }
  );

  it("tries again at the next check when a user couldn't be reached", async () => {
    const { runAt, sendSlots } = await setup({
      search: async () => [appointment],
      chatIds: ["1", "2"],
    });
    sendSlots.mockImplementationOnce(async () => {
      throw new Error("Forbidden");
    });

    await runAt("2026-12-17T08:00:00.000Z");
    await runAt("2026-12-17T12:00:00.000Z");

    expect(sendSlots.mock.calls.map(([chatId]) => chatId)).toEqual(["1", "2", "1"]);
  });
});
