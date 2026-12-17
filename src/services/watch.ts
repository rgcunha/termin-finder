import { client as defaultRedisClient, type IClient as IRedisClient } from "../clients/redis";
import { preventiveServices, type ServiceId } from "../config/preventive-services";

export type Watch = {
  chatId: string;
  serviceId: ServiceId;
  endsAt: string;
  sentSlots: string[];
};

export type WatchService = {
  startWatch(chatId: string, serviceId: ServiceId): Promise<Watch>;
  stopWatch(chatId: string, serviceId: ServiceId): Promise<void>;
  stopWatches(chatId: string): Promise<void>;
  rememberSlots(watch: Watch, slots: string[]): Promise<void>;
  endWatch(watch: Watch): Promise<void>;
  getWatches(): Promise<Watch[]>;
};

export type WatchServiceDeps = {
  redisClient?: Pick<IRedisClient, "setKey" | "replaceKey" | "delKey" | "getValue" | "getKeys">;
  now?: () => Date;
};

export const TIME_ZONE = "Europe/Berlin";
export const WATCH_HOURS = [9, 13, 18];
export const WATCH_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
// The jobs worker ends watches. The extra day only matters when it never runs.
const WATCH_TTL_SECONDS = ((WATCH_DAYS + 1) * DAY_MS) / 1000;

function createWatchService({
  redisClient = defaultRedisClient,
  now = () => new Date(),
}: WatchServiceDeps = {}): WatchService {
  const serviceIds = Object.values(preventiveServices).map(({ id }) => id);
  // Watches saved before users could choose a service. They aren't checked any more.
  const oldWatchKey = (chatId: string) => `termin-finder:watch:${chatId}`;
  const watchKey = (chatId: string, serviceId: ServiceId) =>
    `termin-finder:watch:${serviceId}:${chatId}`;

  async function startWatch(chatId: string, serviceId: ServiceId): Promise<Watch> {
    const endsAt = new Date(now().getTime() + WATCH_DAYS * DAY_MS).toISOString();
    const watch = { chatId, serviceId, endsAt, sentSlots: [] };
    await redisClient.setKey<Watch>(watchKey(chatId, serviceId), watch, WATCH_TTL_SECONDS);
    return watch;
  }

  async function stopWatch(chatId: string, serviceId: ServiceId): Promise<void> {
    await redisClient.delKey(watchKey(chatId, serviceId));
  }

  async function stopWatches(chatId: string): Promise<void> {
    await Promise.all(serviceIds.map((serviceId) => stopWatch(chatId, serviceId)));
    await redisClient.delKey(oldWatchKey(chatId));
  }

  // The jobs worker holds on to a watch while it sends messages. Its user may have stopped or
  // restarted it since then, and that must not be undone.
  async function isCurrent(watch: Watch): Promise<boolean> {
    const current = await redisClient.getValue<Watch>(watchKey(watch.chatId, watch.serviceId));
    return current?.endsAt === watch.endsAt;
  }

  async function rememberSlots(watch: Watch, slots: string[]): Promise<void> {
    if (!(await isCurrent(watch))) return;
    const sentSlots = [...watch.sentSlots, ...slots];
    await redisClient.replaceKey<Watch>(watchKey(watch.chatId, watch.serviceId), {
      ...watch,
      sentSlots,
    });
  }

  async function endWatch(watch: Watch): Promise<void> {
    if (await isCurrent(watch)) await stopWatch(watch.chatId, watch.serviceId);
  }

  async function getWatches(): Promise<Watch[]> {
    const keys = await Promise.all(
      serviceIds.map((serviceId) => redisClient.getKeys(watchKey("*", serviceId)))
    );
    const watches = await Promise.all(keys.flat().map((key) => redisClient.getValue<Watch>(key)));
    return watches.filter((watch) => watch !== null);
  }

  return {
    startWatch,
    stopWatch,
    stopWatches,
    rememberSlots,
    endWatch,
    getWatches,
  };
}

export const watchService = createWatchService();
export default createWatchService;
