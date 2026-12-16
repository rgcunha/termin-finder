import { client as defaultRedisClient, type IClient as IRedisClient } from "../clients/redis";
import { SEARCH_URL } from "../config/practices";
import {
  type AppointmentService,
  appointmentService as defaultAppointmentService,
  SearchPausedError,
} from "./appointment";
import { errorMessage, logger } from "./logger";
import { formatAppointments, formatDate, formatHours } from "./message";
import {
  watchService as defaultWatchService,
  WATCH_DAYS,
  WATCH_HOURS,
  type WatchService,
} from "./watch";

export type CommandsDeps = {
  appointmentService?: AppointmentService;
  watchService?: Pick<WatchService, "startWatch" | "stopWatch">;
  redisClient?: Pick<IRedisClient, "setKeyIfAbsent">;
};

// Each command returns the text to reply with.
export interface ICommands {
  start(): Promise<string>;
  termin(chatId: string): Promise<string>;
  watch(chatId: string): Promise<string>;
  stop(chatId: string): Promise<string>;
}

const COOLDOWN_SECONDS = 60;

function createCommands({
  appointmentService = defaultAppointmentService,
  watchService = defaultWatchService,
  redisClient = defaultRedisClient,
}: CommandsDeps = {}): ICommands {
  async function start(): Promise<string> {
    return [
      "👋 I look for free COVID-19 vaccination appointments in Berlin, for people with public insurance.",
      [
        "/termin shows the next free slots",
        `/watch checks ${WATCH_HOURS.length} times a day for ${WATCH_DAYS} days and sends you new free slots`,
        "/stop ends the checks and deletes your data",
      ].join("\n"),
      "I never book anything: you get a link to book on Doctolib yourself.",
    ].join("\n\n");
  }

  async function termin(chatId: string): Promise<string> {
    const cooldownKey = `termin-finder:cooldown:${chatId}`;
    if (!(await redisClient.setKeyIfAbsent(cooldownKey, true, COOLDOWN_SECONDS))) {
      return "You can search once a minute. Please try again in a moment.";
    }
    try {
      const appointments = await appointmentService.searchVaccinationAppointments();
      if (appointments.length > 0) return formatAppointments(appointments);
      return `No free slots right now. Send /watch and I'll keep checking for ${WATCH_DAYS} days.`;
    } catch (err) {
      if (err instanceof SearchPausedError) {
        return `Searches are paused for now. You can look on Doctolib yourself: ${SEARCH_URL}`;
      }
      logger.error("Search failed", { error: errorMessage(err) });
      return `The search didn't work. Please try again later, or look on Doctolib: ${SEARCH_URL}`;
    }
  }

  async function watch(chatId: string): Promise<string> {
    const { endsAt } = await watchService.startWatch(chatId);
    const endDate = formatDate(new Date(endsAt));
    return `👀 I'll check every day at ${formatHours(WATCH_HOURS)} until ${endDate} and message you when there are new free slots. Send /stop to end this earlier.`;
  }

  async function stop(chatId: string): Promise<string> {
    await watchService.stopWatch(chatId);
    return "Stopped. I no longer check for you, and your data is deleted.";
  }

  return {
    start,
    termin,
    watch,
    stop,
  };
}

export const commands = createCommands();
export default createCommands;
