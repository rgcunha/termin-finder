import { practices as defaultPractices, type Practice } from "../config/practices";
import { errorMessage, logger } from "./logger";
import {
  byTime,
  slotService as defaultSlotService,
  SearchPausedError,
  type SlotService,
} from "./slot";

export type Appointment = {
  practiceName: string;
  slots: string[];
  url: string;
};

export type AppointmentService = {
  searchVaccinationAppointments(): Promise<Appointment[]>;
};

export type AppointmentServiceDeps = {
  slotService?: SlotService;
  practices?: Practice[];
};

type SlotSearch = {
  practice: Practice;
  slots: string[];
  outcome: "searched" | "failed" | "paused";
};

const MAX_PRACTICES = 3;

function createAppointmentService({
  slotService = defaultSlotService,
  practices = defaultPractices,
}: AppointmentServiceDeps = {}): AppointmentService {
  function bySoonestSlot(a: Appointment, b: Appointment): number {
    return byTime(a.slots[0], b.slots[0]);
  }

  async function trySearchSlots(practice: Practice): Promise<SlotSearch> {
    try {
      const slots = await slotService.searchSlots(practice);
      return { practice, slots, outcome: "searched" };
    } catch (err) {
      if (err instanceof SearchPausedError) return { practice, slots: [], outcome: "paused" };
      logger.warn(`Search failed for ${practice.name}`, { error: errorMessage(err) });
      return { practice, slots: [], outcome: "failed" };
    }
  }

  // Unlike Promise.all, this asks one practice at a time, to go easy on Doctolib.
  async function searchSlotsInAllPractices(): Promise<SlotSearch[]> {
    return Array.fromAsync(practices, (practice) => trySearchSlots(practice));
  }

  function toAppointments(slotSearches: SlotSearch[]): Appointment[] {
    const nonEmptySlotSearches = slotSearches.filter(({ slots }) => slots.length > 0);
    return nonEmptySlotSearches.map(({ practice, slots }) => ({
      practiceName: practice.name,
      slots,
      url: practice.bookingUrl,
    }));
  }

  // "No free slots" is only true when every practice could be searched.
  function checkAllSearched(slotSearches: SlotSearch[]): void {
    const isPaused = slotSearches.some(({ outcome }) => outcome === "paused");
    if (isPaused) throw new SearchPausedError();
    const failedSlotSearches = slotSearches.filter(({ outcome }) => outcome === "failed");
    if (failedSlotSearches.length === 0) return;
    throw new Error(
      `Search failed for ${failedSlotSearches.length} of ${practices.length} practices`
    );
  }

  async function searchVaccinationAppointments(): Promise<Appointment[]> {
    if (practices.length === 0) throw new Error("No practices configured");
    const slotSearches = await searchSlotsInAllPractices();
    const appointments = toAppointments(slotSearches);
    if (appointments.length === 0) checkAllSearched(slotSearches);
    return appointments.toSorted(bySoonestSlot).slice(0, MAX_PRACTICES);
  }

  return {
    searchVaccinationAppointments,
  };
}

export const appointmentService = createAppointmentService();
export default createAppointmentService;
