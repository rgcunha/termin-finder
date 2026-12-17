import { HealthProfileError } from "../clients/health-profile";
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
}

const COOLDOWN_SECONDS = 60;

function createCommands({
  appointmentService = defaultAppointmentService,
  watchService = defaultWatchService,
  redisClient = defaultRedisClient,
  checkups = defaultCheckups,
}: CommandsDeps = {}): ICommands {
  async function start(): Promise<Reply> {
    const text = [
      "👋 I look for free appointments for preventive check-ups and COVID-19 vaccinations in Berlin, for people with public insurance.",
      [
        "/termin shows the next free slots for a service you choose",
        `/watch checks a service ${WATCH_HOURS.length} times a day for ${WATCH_DAYS} days and sends you new free slots`,
        "/checkups shows which check-ups public insurance covers for you, and from when",
        "/stop ends all checks and deletes your data",
      ].join("\n"),
      "I never book anything: you get a link to book on Doctolib yourself.",
    ].join("\n\n");
    return { text };
  }

  function toServiceButtons(command: string): Button[] {
    return Object.values(preventiveServices).map(({ id, name }) => ({
      text: name,
      action: `${command}:${id}`,
    }));
  }

  async function termin(): Promise<Reply> {
    return { text: "What would you like to book?", buttons: toServiceButtons("termin") };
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
    if (!appointmentService.hasPractices(serviceId)) return explainNoPractices(service);
    const canSearch = await startCooldown(chatId);
    if (!canSearch) return { text: "You can search once a minute. Please try again in a moment." };
    try {
      return await getSearchReply(service);
    } catch (err) {
      return explainFailure(service, err);
    }
  }

  async function watch(): Promise<Reply> {
    return { text: "What should I keep looking for?", buttons: toServiceButtons("watch") };
  }

  async function startWatch(chatId: string, serviceId: ServiceId): Promise<Reply> {
    const service = preventiveServices[serviceId];
    if (!appointmentService.hasPractices(serviceId)) return explainNoPractices(service);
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

  // Returns false when the health profile service can't delete them.
  async function delAnswers(chatId: string): Promise<boolean> {
    try {
      await checkups.delAnswers(chatId);
      return true;
    } catch (err) {
      if (!(err instanceof HealthProfileError)) throw err;
      logger.error("Could not delete the check-up answers", { error: err.message });
      return false;
    }
  }

  async function stop(chatId: string): Promise<Reply> {
    await watchService.stopWatches(chatId);
    const isDeleted = await delAnswers(chatId);
    if (isDeleted) return { text: "Stopped. I no longer check for you, and your data is deleted." };
    return {
      text: "I've stopped checking for you, but I couldn't delete your check-up answers. Please send /stop again later.",
    };
  }

  return {
    start,
    termin,
    search,
    watch,
    startWatch,
    stopWatch,
    stop,
  };
}

export const commands = createCommands();
export default createCommands;
