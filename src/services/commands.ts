import { client as defaultRedisClient, type IClient as IRedisClient } from "../clients/redis";
import {
  type PreventiveService,
  preventiveServices,
  type ServiceId,
} from "../config/preventive-services";
import {
  type AppointmentService,
  appointmentService as defaultAppointmentService,
} from "./appointment";
import { type Checkups, checkups as defaultCheckups } from "./checkups";
import { errorMessage, logger } from "./logger";
import { formatAppointments, formatDate, formatHours } from "./message";
import { SearchPausedError } from "./slot";
import { trendService as defaultTrendService, type TrendService } from "./trends";
import { toTrendsReply } from "./trends-reply";
import {
  watchService as defaultWatchService,
  WATCH_DAYS,
  WATCH_HOURS,
  type WatchService,
} from "./watch";

export type CommandsDeps = {
  appointmentService?: AppointmentService;
  watchService?: Pick<WatchService, "startWatch" | "stopWatch" | "stopWatches">;
  redisClient?: Pick<IRedisClient, "setKeyIfAbsent">;
  checkups?: Pick<Checkups, "delAnswers">;
  trendService?: Pick<TrendService, "getTrends">;
  now?: () => Date;
};

export type Button = { text: string; action: string };
export type Reply = { text: string; buttons?: Button[] };

export interface ICommands {
  start(): Promise<Reply>;
  termin(): Promise<Reply>;
  search(chatId: string, serviceId: ServiceId): Promise<Reply>;
  watch(): Promise<Reply>;
  startWatch(chatId: string, serviceId: ServiceId): Promise<Reply>;
  stopWatch(chatId: string, serviceId: ServiceId): Promise<Reply>;
  stop(chatId: string): Promise<Reply>;
  trends(): Promise<Reply>;
}

const COOLDOWN_SECONDS = 60;

function createCommands({
  appointmentService = defaultAppointmentService,
  watchService = defaultWatchService,
  redisClient = defaultRedisClient,
  checkups = defaultCheckups,
  trendService = defaultTrendService,
  now = () => new Date(),
}: CommandsDeps = {}): ICommands {
  async function start(): Promise<Reply> {
    const text = [
      "👋 I look for free appointments for preventive check-ups and vaccinations in Berlin, for people with public insurance.",
      [
        "/termin shows the next free slots for a service you choose",
        `/watch checks a service ${WATCH_HOURS.length} times a day for ${WATCH_DAYS} days and sends you new free slots`,
        "/checkups shows which check-ups public insurance covers for you, and from when",
        "/trends shows whether COVID-19, flu and RSV are rising in Berlin's wastewater",
        "/stop ends all checks and deletes your data",
      ].join("\n"),
      "I never book anything: you get a link to book on Doctolib yourself.",
    ].join("\n\n");
    return { text };
  }

  // Says before the tap whether the bot searches practices or only links to Doctolib.
  function toPracticesLabel(serviceId: ServiceId): string {
    const practiceCount = appointmentService.countPractices(serviceId);
    if (practiceCount === 0) return "Doctolib link";
    return practiceCount === 1 ? "1 practice" : `${practiceCount} practices`;
  }

  async function termin(): Promise<Reply> {
    const buttons = Object.values(preventiveServices).map(({ id, name }) => ({
      text: `${name} · ${toPracticesLabel(id)}`,
      action: `termin:${id}`,
    }));
    return { text: "What would you like to book?", buttons };
  }

  function hasPractices(serviceId: ServiceId): boolean {
    return appointmentService.countPractices(serviceId) > 0;
  }

  // Returns false while the cooldown of an earlier search is still running.
  async function startCooldown(chatId: string): Promise<boolean> {
    const cooldownKey = `termin-finder:cooldown:${chatId}`;
    return redisClient.setKeyIfAbsent(cooldownKey, true, COOLDOWN_SECONDS);
  }

  function explainNoPractices({ name, searchUrl }: PreventiveService): Reply {
    const text = `${name}: I don't know any practices for this yet. You can look on Doctolib: ${searchUrl}`;
    return { text };
  }

  async function getSearchReply(service: PreventiveService): Promise<Reply> {
    const appointments = await appointmentService.searchAppointments(service.id);
    if (appointments.length > 0) return { text: formatAppointments(service, appointments) };
    return {
      text: `${service.name}: no free slots right now.`,
      buttons: [{ text: `Keep looking for ${WATCH_DAYS} days`, action: `watch:${service.id}` }],
    };
  }

  function explainFailure({ searchUrl }: PreventiveService, err: unknown): Reply {
    if (err instanceof SearchPausedError) {
      return {
        text: `Searches are paused for now. You can look on Doctolib yourself: ${searchUrl}`,
      };
    }
    logger.error("Search failed", { error: errorMessage(err) });
    return {
      text: `The search didn't work. Please try again later, or look on Doctolib: ${searchUrl}`,
    };
  }

  async function search(chatId: string, serviceId: ServiceId): Promise<Reply> {
    const service = preventiveServices[serviceId];
    if (!hasPractices(serviceId)) return explainNoPractices(service);
    const canSearch = await startCooldown(chatId);
    if (!canSearch) return { text: "You can search once a minute. Please try again in a moment." };
    try {
      return await getSearchReply(service);
    } catch (err) {
      return explainFailure(service, err);
    }
  }

  // Only services with practices: without them there is nothing to check.
  async function watch(): Promise<Reply> {
    const services = Object.values(preventiveServices).filter(({ id }) => hasPractices(id));
    const buttons = services.map(({ id, name }) => ({ text: name, action: `watch:${id}` }));
    return { text: "What should I keep looking for?", buttons };
  }

  async function startWatch(chatId: string, serviceId: ServiceId): Promise<Reply> {
    const service = preventiveServices[serviceId];
    if (!hasPractices(serviceId)) return explainNoPractices(service);
    const { endsAt } = await watchService.startWatch(chatId, serviceId);
    const endDate = formatDate(new Date(endsAt));
    return {
      text: `👀 ${service.name}: I'll check every day at ${formatHours(WATCH_HOURS)} until ${endDate} and message you when there are new free slots. Send /stop to end all checks.`,
    };
  }

  async function stopWatch(chatId: string, serviceId: ServiceId): Promise<Reply> {
    await watchService.stopWatch(chatId, serviceId);
    return { text: `${preventiveServices[serviceId].name}: I've stopped checking.` };
  }

  async function stop(chatId: string): Promise<Reply> {
    const [, isDeleted] = await Promise.all([
      watchService.stopWatches(chatId),
      checkups.delAnswers(chatId),
    ]);
    if (isDeleted) return { text: "Stopped. I no longer check for you, and your data is deleted." };
    return {
      text: "I've stopped checking for you, but I couldn't delete your check-up answers. Please send /stop again later.",
    };
  }

  async function trends(): Promise<Reply> {
    return toTrendsReply(await trendService.getTrends(), now());
  }

  return {
    start,
    termin,
    search,
    watch,
    startWatch,
    stopWatch,
    stop,
    trends,
  };
}

export const commands = createCommands();
export default createCommands;
