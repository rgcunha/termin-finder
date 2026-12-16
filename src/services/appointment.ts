import {
  type AvailabilitySearchResults,
  client as defaultDoctolibClient,
  type IClient as IDoctolibClient,
} from "../clients/doctolib";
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
  practices?: Practice[];
  now?: () => Date;
};

const MAX_APPOINTMENTS = 3;
const DAYS_PER_SEARCH = 5;

function createAppointmentService({
  doctolibClient = defaultDoctolibClient,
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

  // Returns the earliest free slots across all practices, asking one practice at a time.
  async function searchVaccinationAppointments(): Promise<Appointment[]> {
    if (practices.length === 0) throw new Error("No practices configured");

    const appointments: Appointment[] = [];
    let failed = 0;
    for (const practice of practices) {
      try {
        appointments.push(...(await searchPractice(practice)));
      } catch (err) {
        failed += 1;
        logger.warn(`Search failed for ${practice.name}`, { error: errorMessage(err) });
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
