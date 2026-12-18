import { client as defaultAmelagClient, type IClient as IAmelagClient } from "../../clients/amelag";
import { client as defaultRedisClient, type IClient as IRedisClient } from "../../clients/redis";
import { type Trends, toTrends } from "./trend";

export type TrendService = {
  updateTrends(): Promise<void>;
  getTrends(): Promise<Trends | null>;
};

export type TrendServiceDeps = {
  amelagClient?: IAmelagClient;
  redisClient?: Pick<IRedisClient, "setKey" | "getValue">;
  now?: () => Date;
};

const TRENDS_KEY = "termin-finder:trends";
const DAY_MS = 24 * 60 * 60 * 1000;
// Replaced every day; kept longer, so that a failed download still leaves the last trends.
const TRENDS_TTL_SECONDS = 8 * 24 * 60 * 60;
// Enough for the latest measurements, the week before them and the 21 days a trend counts.
const HISTORY_DAYS = 35;

function createTrendService({
  amelagClient = defaultAmelagClient,
  redisClient = defaultRedisClient,
  now = () => new Date(),
}: TrendServiceDeps = {}): TrendService {
  function toSince(): string {
    const since = new Date(now().getTime() - HISTORY_DAYS * DAY_MS);
    return since.toISOString().slice(0, 10);
  }

  async function updateTrends(): Promise<void> {
    const amelagRows = await amelagClient.getBerlinRows(toSince());
    await redisClient.setKey(TRENDS_KEY, toTrends(amelagRows), TRENDS_TTL_SECONDS);
  }

  async function getTrends(): Promise<Trends | null> {
    return redisClient.getValue<Trends>(TRENDS_KEY);
  }

  return { updateTrends, getTrends };
}

export const trendService = createTrendService();
export default createTrendService;
