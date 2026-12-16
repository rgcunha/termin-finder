import { client as defaultRedisClient, type IClient as IRedisClient } from "../clients/redis";

export type User = {
  id: string;
  chatId: string;
};

export type Watch = {
  userId: string;
  chatId: string;
  endsAt: string;
};

export type WatchService = {
  startWatch(user: User): Promise<Watch>;
  stopWatch(userId: string): Promise<void>;
  getWatches(): Promise<Watch[]>;
};

export type WatchServiceDeps = {
  redisClient?: Pick<IRedisClient, "setKey" | "delKey" | "getValue" | "getKeys">;
  now?: () => Date;
};

// When the jobs worker checks for everyone watching, in Berlin time.
export const WATCH_HOURS = [9, 13, 18];
export const WATCH_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
// The jobs worker ends watches. The extra day only matters when it never runs.
const WATCH_TTL_SECONDS = ((WATCH_DAYS + 1) * DAY_MS) / 1000;

function createWatchService({
  redisClient = defaultRedisClient,
  now = () => new Date(),
}: WatchServiceDeps = {}): WatchService {
  const nsWatch = "termin-finder:watch";

  // Starting again restarts the 3 days.
  async function startWatch(user: User): Promise<Watch> {
    const endsAt = new Date(now().getTime() + WATCH_DAYS * DAY_MS).toISOString();
    const watch = { userId: user.id, chatId: user.chatId, endsAt };
    await redisClient.setKey<Watch>(`${nsWatch}:${user.id}`, watch, WATCH_TTL_SECONDS);
    return watch;
  }

  async function stopWatch(userId: string): Promise<void> {
    await redisClient.delKey(`${nsWatch}:${userId}`);
  }

  async function getWatches(): Promise<Watch[]> {
    const keys = await redisClient.getKeys(`${nsWatch}:*`);
    const watches = await Promise.all(keys.map((key) => redisClient.getValue<Watch>(key)));
    return watches.filter((watch) => watch !== null);
  }

  return {
    startWatch,
    stopWatch,
    getWatches,
  };
}

export const watchService = createWatchService();
export default createWatchService;
