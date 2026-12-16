import {
  type AvailabilitySearchResults,
  DoctolibBlockedError,
  client as defaultDoctolibClient,
  type IClient as IDoctolibClient,
} from "../clients/doctolib";
import { client as defaultRedisClient, type IClient as IRedisClient } from "../clients/redis";
import { practices as defaultPractices, type Practice } from "../config/practices";
import { errorMessage, logger } from "./logger";

export type Appointment = {
  practiceName: string;
  start: string;
  url: string;
};

export type AppointmentService = {
  searchVaccinationAppointments(): Promise<Appointment[]>;
};

export type AppointmentServiceDeps = {
  doctolibClient?: IDoctolibClient;
  redisClient?: Pick<IRedisClient, "getValue" | "setKey">;
  practices?: Practice[];
  now?: () => Date;
};

const MAX_APPOINTMENTS = 3;
const DAYS_PER_SEARCH = 5;
const PAUSE_KEY = "termin-finder:search-paused";
const PAUSE_SECONDS = 24 * 60 * 60;

export class SearchPausedError extends Error {
  constructor() {
    super("Searches are paused because Doctolib refused a request");
    this.name = "SearchPausedError";
  }
}

function createAppointmentService({
  doctolibClient = defaultDoctolibClient,
  redisClient = defaultRedisClient,
  practices = defaultPractices,
  now = () => new Date(),
}: AppointmentServiceDeps = {}): AppointmentService {
  function getSlots({ availabilities, next_slot }: AvailabilitySearchResults): string[] {
    const slots = availabilities.flatMap((availability) => availability.slots);
    // Doctolib names the next free slot when the searched days are full.
    return slots.length === 0 && next_slot ? [next_slot] : slots;
  }

  async function searchPractice(practice: Practice): Promise<Appointment[]> {
    const searchResults = await doctolibClient.searchAvailabilities({
      startDateTime: now().toISOString(),
      visitMotiveId: practice.visitMotiveId,
      agendaIds: practice.agendaIds,
      practiceId: practice.practiceId,
      insuranceSector: "public",
      limit: DAYS_PER_SEARCH,
    });
    return getSlots(searchResults).map((start) => ({
      practiceName: practice.name,
      start,
      url: practice.bookingUrl,
    }));
  }

  // Returns the earliest free slots across all practices, asking one practice at a time. Once
  // Doctolib refuses a request, no process asks again until the pause in Redis has expired.
  async function searchVaccinationAppointments(): Promise<Appointment[]> {
    if (practices.length === 0) throw new Error("No practices configured");
    if (await redisClient.getValue(PAUSE_KEY)) throw new SearchPausedError();

    const appointments: Appointment[] = [];
    let failed = 0;
    for (const practice of practices) {
      try {
        appointments.push(...(await searchPractice(practice)));
      } catch (err) {
        logger.warn(`Search failed for ${practice.name}`, { error: errorMessage(err) });
        if (err instanceof DoctolibBlockedError) {
          await redisClient.setKey(PAUSE_KEY, true, PAUSE_SECONDS);
          if (appointments.length === 0) throw new SearchPausedError();
          break;
        }
        failed += 1;
      }
    }
    if (failed === practices.length) throw new Error("Search failed for every practice");

    return appointments
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
      .slice(0, MAX_APPOINTMENTS);
  }

  return {
    searchVaccinationAppointments,
  };
}

export const appointmentService = createAppointmentService();
export default createAppointmentService;
