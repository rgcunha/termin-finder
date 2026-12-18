import {
  type AvailabilitySearchParams,
  type AvailabilitySearchResults,
  DoctolibBlockedError,
  client as defaultDoctolibClient,
  type IClient as IDoctolibClient,
} from "../../clients/doctolib";
import { client as defaultRedisClient, type IClient as IRedisClient } from "../../clients/redis";
import type { Practice } from "../../config/practices";
import { errorMessage, logger } from "../logger";

export type SlotService = {
  searchSlots(practice: Practice): Promise<string[]>;
};

export type SlotServiceDeps = {
  doctolibClient?: IDoctolibClient;
  redisClient?: Pick<IRedisClient, "getValue" | "setKey">;
  now?: () => Date;
};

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

export function byTime(a: string, b: string): number {
  return Date.parse(a) - Date.parse(b);
}

function createSlotService({
  doctolibClient = defaultDoctolibClient,
  redisClient = defaultRedisClient,
  now = () => new Date(),
}: SlotServiceDeps = {}): SlotService {
  function toFreeDays({ availabilities }: AvailabilitySearchResults): string[][] {
    const days = availabilities.map(({ slots }) => slots.toSorted(byTime));
    return days.filter((slots) => slots.length > 0);
  }

  // Offers a choice of times: the first and last slot of the first free day and the first slot of
  // the next one, filled up with the earliest other slots.
  function pickSlots(searchResults: AvailabilitySearchResults): string[] {
    const days = toFreeDays(searchResults);
    const [firstDay = [], nextDay = []] = days;
    const preferredSlots = [...firstDay.slice(0, 1), ...firstDay.slice(-1), ...nextDay.slice(0, 1)];
    const uniqueSlots = [...new Set([...preferredSlots, ...days.flat()])];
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

  return {
    searchSlots,
  };
}

export const slotService = createSlotService();
export default createSlotService;
