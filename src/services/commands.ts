import { client as defaultRedisClient, type IClient as IRedisClient } from "../clients/redis";
import { SEARCH_URL } from "../config/practices";
import {
  type AppointmentService,
  appointmentService as defaultAppointmentService,
  SearchPausedError,
} from "./appointment";
import { errorMessage, logger } from "./logger";
import { formatAppointments } from "./message";
import type { User } from "./user";

export type CommandsDeps = {
  appointmentService?: AppointmentService;
  redisClient?: Pick<IRedisClient, "setKeyIfAbsent">;
};

// Each command returns the text to reply with.
export interface ICommands {
  start(): Promise<string>;
  termin(user: User): Promise<string>;
}

const COOLDOWN_SECONDS = 60;

function createCommands({
  appointmentService = defaultAppointmentService,
  redisClient = defaultRedisClient,
}: CommandsDeps = {}): ICommands {
  async function start(): Promise<string> {
    return [
      "👋 I look for free flu vaccination appointments in Berlin, for people with public insurance.",
      "/termin shows the next free slots",
      "I never book anything: you get a link to book on Doctolib yourself.",
    ].join("\n\n");
  }

  async function termin(user: User): Promise<string> {
    const cooldownKey = `termin-finder:cooldown:${user.id}`;
    if (!(await redisClient.setKeyIfAbsent(cooldownKey, true, COOLDOWN_SECONDS))) {
      return "You can search once a minute. Please try again in a moment.";
    }
    try {
      const appointments = await appointmentService.searchVaccinationAppointments();
      if (appointments.length > 0) return formatAppointments(appointments);
      return "No free slots right now.";
    } catch (err) {
      if (err instanceof SearchPausedError) {
        return `Searches are paused for now. You can look on Doctolib yourself: ${SEARCH_URL}`;
      }
      logger.error("Search failed", { error: errorMessage(err) });
      return `The search didn't work. Please try again later, or look on Doctolib: ${SEARCH_URL}`;
    }
  }

  return {
    start,
    termin,
  };
}

export const commands = createCommands();
export default createCommands;
