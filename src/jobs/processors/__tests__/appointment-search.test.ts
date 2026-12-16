import { describe, expect, it, mock } from "bun:test";
import type Queue from "bull";
import { createFakeRedis } from "../../../clients/__tests__/fake-redis";
import { type Appointment, SearchPausedError } from "../../../services/appointment";
import createWatchService from "../../../services/watch";
import createAppointmentSearchProcessor from "../appointment-search";

const job = { id: "1" } as Queue.Job;
const appointment: Appointment = {
  practiceName: "Praxis 1",
  start: "2026-12-20T08:00:00.000+01:00",
  url: "https://example.test/1",
};

// Starts one watch per user at `startedAt`; jobs run at whatever time `clock.now` is set to.
async function setup({
  search = async () => [],
  userIds = ["1"],
  startedAt = "2026-12-16T09:00:00.000Z",
}: {
  search?: () => Promise<Appointment[]>;
  userIds?: string[];
  startedAt?: string;
}) {
  const clock = { now: new Date(startedAt) };
  const now = () => clock.now;
  const watchService = createWatchService({ redisClient: createFakeRedis().client, now });
  for (const id of userIds) await watchService.startWatch({ id, chatId: `chat-${id}` });

  const searchVaccinationAppointments = mock(search);
  const sendMessage = mock(async (_chatId: string, _text: string) => {});
  const askToWatchAgain = mock(async (_chatId: string) => {});
  const processor = createAppointmentSearchProcessor({
    appointmentService: { searchVaccinationAppointments },
    watchService,
    sendMessage,
    askToWatchAgain,
    now,
  });

  async function runAt(time: string) {
    clock.now = new Date(time);
    await processor.execute(job);
  }

  return { runAt, watchService, searchVaccinationAppointments, sendMessage, askToWatchAgain };
}

describe("appointment search processor", () => {
  it("doesn't search when nobody is watching", async () => {
    const { runAt, searchVaccinationAppointments } = await setup({ userIds: [] });

    await runAt("2026-12-17T07:00:00.000Z");

    expect(searchVaccinationAppointments).not.toHaveBeenCalled();
  });

  it("searches once for all watchers, then messages each and ends the watches", async () => {
    const { runAt, watchService, searchVaccinationAppointments, sendMessage } = await setup({
      search: async () => [appointment],
      userIds: ["1", "2"],
    });

    await runAt("2026-12-17T07:00:00.000Z");

    expect(searchVaccinationAppointments).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls.map(([chatId]) => chatId)).toEqual(["chat-1", "chat-2"]);
    expect(sendMessage.mock.calls[0][1]).toContain("Praxis 1");
    expect(await watchService.getWatches()).toEqual([]);
  });

  it("stays quiet and keeps watching when there are no slots", async () => {
    const { runAt, watchService, sendMessage } = await setup({});

    await runAt("2026-12-17T07:00:00.000Z");

    expect(sendMessage).not.toHaveBeenCalled();
    expect(await watchService.getWatches()).toHaveLength(1);
  });

  it.each([
    ["in the morning", "2026-12-16T07:30:00.000Z"],
    ["between two runs", "2026-12-16T10:00:00.000Z"],
    ["in the evening", "2026-12-16T21:00:00.000Z"],
  ])(
    "searches 9 times for a watch started %s, then asks to watch again",
    async (_when, startedAt) => {
      const { runAt, watchService, searchVaccinationAppointments, sendMessage, askToWatchAgain } =
        await setup({
          startedAt,
        });

      for (let day = 16; day <= 22; day++) {
        // 9:00, 13:00 and 18:00 in Berlin.
        for (const hour of ["08", "12", "17"]) {
          const run = `2026-12-${day}T${hour}:00:00.000Z`;
          if (run > startedAt) await runAt(run);
        }
      }

      expect(searchVaccinationAppointments).toHaveBeenCalledTimes(9);
      expect(sendMessage).not.toHaveBeenCalled();
      expect(askToWatchAgain.mock.calls).toEqual([["chat-1"]]);
      expect(await watchService.getWatches()).toEqual([]);
    }
  );

  it("ends a finished watch without searching", async () => {
    const { runAt, searchVaccinationAppointments, askToWatchAgain } = await setup({});

    await runAt("2026-12-19T12:00:00.000Z");

    expect(searchVaccinationAppointments).not.toHaveBeenCalled();
    expect(askToWatchAgain).toHaveBeenCalledTimes(1);
  });

  it.each([new SearchPausedError(), new Error("timeout")])(
    "keeps watching when the search fails: %p",
    async (error) => {
      const { runAt, watchService, sendMessage } = await setup({
        search: async () => {
          throw error;
        },
      });

      await runAt("2026-12-17T08:00:00.000Z");

      expect(sendMessage).not.toHaveBeenCalled();
      expect(await watchService.getWatches()).toHaveLength(1);
    }
  );

  it("keeps the watch of a user who couldn't be reached, and still messages the others", async () => {
    const { runAt, watchService, sendMessage } = await setup({
      search: async () => [appointment],
      userIds: ["1", "2"],
    });
    sendMessage.mockImplementationOnce(async () => {
      throw new Error("Forbidden");
    });

    await runAt("2026-12-17T07:00:00.000Z");

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect((await watchService.getWatches()).map(({ userId }) => userId)).toEqual(["1"]);
  });
});
