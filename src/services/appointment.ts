import {
  type AvailabilitySearchParams,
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

type PracticeSearch = {
  practice: Practice;
  starts: string[];
  outcome: "searched" | "failed" | "paused";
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

  function bySoonestStart(a: Appointment, b: Appointment): number {
    return byTime(a.starts[0], b.starts[0]);
  }

  function getFreeDays({ availabilities }: AvailabilitySearchResults): string[][] {
    const days = availabilities.map(({ slots }) => slots.toSorted(byTime));
    return days.filter((slots) => slots.length > 0);
  }

  // Offers a choice of times: the first and last slot of the first free day and the first slot of
  // the next one, filled up with the earliest other slots.
  function pickSlots(searchResults: AvailabilitySearchResults): string[] {
    const days = getFreeDays(searchResults);
    const [firstDay = [], nextDay = []] = days;
    const preferred = [...firstDay.slice(0, 1), ...firstDay.slice(-1), ...nextDay.slice(0, 1)];
    const uniqueSlots = [...new Set([...preferred, ...days.flat()])];
    return uniqueSlots.slice(0, SLOTS_PER_PRACTICE).toSorted(byTime);
  }

  function toSearchParams(practice: Practice, start: Date): AvailabilitySearchParams {
    return {
      startDateTime: start.toISOString(),
      visitMotiveId: practice.visitMotiveId,
      agendaIds: practice.agendaIds,
      practiceId: practice.practiceId,
      insuranceSector: "public",
      limit: DAYS_PER_SEARCH,
    };
  }

  // The pause is kept in Redis, so that it also stops the other process.
  async function pauseSearches(reason: string): Promise<void> {
    logger.warn("Searches paused", { error: reason });
    await redisClient.setKey(PAUSE_KEY, true, PAUSE_SECONDS);
  }

  async function searchFrom(practice: Practice, start: Date): Promise<AvailabilitySearchResults> {
    const isPaused = await redisClient.getValue(PAUSE_KEY);
    if (isPaused) throw new SearchPausedError();
    try {
      return await doctolibClient.searchAvailabilities(toSearchParams(practice, start));
    } catch (err) {
      if (!(err instanceof DoctolibBlockedError)) throw err;
      await pauseSearches(err.message);
      throw new SearchPausedError();
    }
  }

  async function searchSlotsAround(practice: Practice, nextSlot: string): Promise<string[]> {
    try {
      const searchResults = await searchFrom(practice, new Date(nextSlot));
      const slots = pickSlots(searchResults);
      return slots.length > 0 ? slots : [nextSlot];
    } catch (err) {
      logger.warn(`Second search failed for ${practice.name}`, { error: errorMessage(err) });
      return [nextSlot];
    }
  }

  // When the first days are full, Doctolib only names the next free slot, so a second search is
  // needed to find the others around it.
  async function searchSlots(practice: Practice): Promise<string[]> {
    const searchResults = await searchFrom(practice, now());
    const { next_slot: nextSlot } = searchResults;
    const slots = pickSlots(searchResults);
    if (slots.length > 0 || !nextSlot) return slots;
    return searchSlotsAround(practice, nextSlot);
  }

  async function searchPractice(practice: Practice): Promise<PracticeSearch> {
    try {
      const starts = await searchSlots(practice);
      return { practice, starts, outcome: "searched" };
    } catch (err) {
      if (err instanceof SearchPausedError) return { practice, starts: [], outcome: "paused" };
      logger.warn(`Search failed for ${practice.name}`, { error: errorMessage(err) });
      return { practice, starts: [], outcome: "failed" };
    }
  }

  // Asks one practice at a time, to go easy on Doctolib, and stops once searches are paused.
  async function searchPractices([practice, ...rest]: Practice[]): Promise<PracticeSearch[]> {
    if (!practice) return [];
    const search = await searchPractice(practice);
    if (search.outcome === "paused") return [search];
    const otherSearches = await searchPractices(rest);
    return [search, ...otherSearches];
  }

  function getAppointments(searches: PracticeSearch[]): Appointment[] {
    const successful = searches.filter(({ starts }) => starts.length > 0);
    return successful.map(({ practice, starts }) => ({
      practiceName: practice.name,
      starts,
      url: practice.bookingUrl,
    }));
  }

  // "No free slots" is only true when every practice could be searched.
  function checkAllSearched(searches: PracticeSearch[]): void {
    const isPaused = searches.some(({ outcome }) => outcome === "paused");
    if (isPaused) throw new SearchPausedError();
    const failed = searches.filter(({ outcome }) => outcome === "failed");
    if (failed.length === 0) return;
    throw new Error(`Search failed for ${failed.length} of ${practices.length} practices`);
  }

  async function searchVaccinationAppointments(): Promise<Appointment[]> {
    if (practices.length === 0) throw new Error("No practices configured");
    const searches = await searchPractices(practices);
    const appointments = getAppointments(searches);
    if (appointments.length === 0) checkAllSearched(searches);
    return appointments.toSorted(bySoonestStart).slice(0, MAX_PRACTICES);
  }

  return {
    searchVaccinationAppointments,
  };
}

export const appointmentService = createAppointmentService();
export default createAppointmentService;
