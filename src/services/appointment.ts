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
  starts: string[];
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

const MAX_PRACTICES = 3;
const SLOTS_PER_PRACTICE = 3;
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
  function byTime(a: string, b: string): number {
    return Date.parse(a) - Date.parse(b);
  }

  // Offers a choice of times: the first and last slot of the first free day and the first slot of the
  // next free day. Fills up with the earliest other slots when those are fewer than 3.
  function pickSlots({ availabilities, next_slot }: AvailabilitySearchResults): string[] {
    const days = availabilities.map(({ slots }) => slots.toSorted(byTime)).filter((d) => d.length);
    if (days.length === 0) return next_slot ? [next_slot] : [];

    const [firstDay, nextDay = []] = days;
    const preferred = [firstDay[0], ...firstDay.slice(-1), ...nextDay.slice(0, 1)];
    return [...new Set([...preferred, ...days.flat()])].slice(0, SLOTS_PER_PRACTICE).sort(byTime);
  }

  function searchFrom(practice: Practice, start: Date): Promise<AvailabilitySearchResults> {
    return doctolibClient.searchAvailabilities({
      startDateTime: start.toISOString(),
      visitMotiveId: practice.visitMotiveId,
      agendaIds: practice.agendaIds,
      practiceId: practice.practiceId,
      insuranceSector: "public",
      limit: DAYS_PER_SEARCH,
    });
  }

  async function searchPractice(practice: Practice): Promise<Appointment | null> {
    let searchResults = await searchFrom(practice, now());
    // When these days are full, Doctolib only names the next free slot. Searching once more from
    // there finds the other slots around it.
    if (searchResults.total === 0 && searchResults.next_slot) {
      const { next_slot } = searchResults;
      searchResults = { ...(await searchFrom(practice, new Date(next_slot))), next_slot };
    }
    const starts = pickSlots(searchResults);
    if (starts.length === 0) return null;
    return { practiceName: practice.name, starts, url: practice.bookingUrl };
  }

  // Returns up to 3 free slots for each practice, soonest first, asking one practice at a time.
  // Once Doctolib refuses a request, no process asks again until the pause in Redis has expired.
  async function searchVaccinationAppointments(): Promise<Appointment[]> {
    if (practices.length === 0) throw new Error("No practices configured");
    if (await redisClient.getValue(PAUSE_KEY)) throw new SearchPausedError();

    const appointments: Appointment[] = [];
    let failed = 0;
    for (const practice of practices) {
      try {
        const appointment = await searchPractice(practice);
        if (appointment) appointments.push(appointment);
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

    return appointments.sort((a, b) => byTime(a.starts[0], b.starts[0])).slice(0, MAX_PRACTICES);
  }

  return {
    searchVaccinationAppointments,
  };
}

export const appointmentService = createAppointmentService();
export default createAppointmentService;
