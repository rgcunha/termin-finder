import { describe, expect, it } from "bun:test";
import { createFakeRedis } from "../../clients/__tests__/fake-redis";
import createWatchService from "../watch";

const chatId = "1";

function setup() {
  const clock = { now: new Date("2026-12-16T09:00:00.000Z") };
  const redis = createFakeRedis();
  const service = createWatchService({ redisClient: redis.client, now: () => clock.now });
  return { service, redis, clock };
}

describe("watch service", () => {
  it("starts a watch that ends after 3 days", async () => {
    const { service } = setup();

    const watch = await service.startWatch(chatId);

    expect(watch).toEqual({
      chatId,
      endsAt: "2026-12-19T09:00:00.000Z",
      sentSlots: [],
    });
    expect(await service.getWatches()).toEqual([watch]);
  });

  it("restarts the 3 days, keeping one watch per user", async () => {
    const { service, clock } = setup();
    await service.startWatch(chatId);

    clock.now = new Date("2026-12-18T09:00:00.000Z");
    const watch = await service.startWatch(chatId);

    expect(watch.endsAt).toBe("2026-12-21T09:00:00.000Z");
    expect(await service.getWatches()).toEqual([watch]);
  });

  it("deletes everything stored about the user on stop", async () => {
    const { service, redis } = setup();
    await service.startWatch(chatId);

    await service.stopWatch(chatId);

    expect(redis.values.size).toBe(0);
  });

  it("lets Redis drop a watch that was never ended", async () => {
    const { service, redis } = setup();

    await service.startWatch(chatId);

    expect([...redis.ttls.values()]).toEqual([4 * 24 * 60 * 60]);
  });

  it("remembers the slots sent until the watch restarts", async () => {
    const { service } = setup();
    const watch = await service.startWatch(chatId);

    await service.rememberSlots(watch, ["a"]);
    const [updatedWatch] = await service.getWatches();
    expect(updatedWatch.sentSlots).toEqual(["a"]);

    await service.rememberSlots(updatedWatch, ["b"]);
    expect((await service.getWatches())[0].sentSlots).toEqual(["a", "b"]);

    await service.startWatch(chatId);
    expect((await service.getWatches())[0].sentSlots).toEqual([]);
  });

  it("doesn't bring back a stopped watch", async () => {
    const { service } = setup();
    const watch = await service.startWatch(chatId);
    await service.stopWatch(chatId);

    await service.rememberSlots(watch, ["a"]);

    expect(await service.getWatches()).toEqual([]);
  });

  it("leaves a watch alone that was restarted in the meantime", async () => {
    const { service, clock } = setup();
    const oldWatch = await service.startWatch(chatId);
    clock.now = new Date("2026-12-18T09:00:00.000Z");
    const restartedWatch = await service.startWatch(chatId);

    await service.rememberSlots(oldWatch, ["a"]);
    await service.endWatch(oldWatch);

    expect(await service.getWatches()).toEqual([restartedWatch]);
  });

  it("ends a watch that wasn't restarted", async () => {
    const { service } = setup();
    const watch = await service.startWatch(chatId);

    await service.endWatch(watch);

    expect(await service.getWatches()).toEqual([]);
  });
});
