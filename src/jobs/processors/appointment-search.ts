import type Queue from "bull";
import type { Appointment, AppointmentService } from "../../services/appointment";
import { errorMessage, logger } from "../../services/logger";
import type { Watch, WatchService } from "../../services/watch";

export type AppointmentSearchDeps = {
  appointmentService: Pick<AppointmentService, "searchAppointments">;
  watchService: Pick<WatchService, "getWatches" | "endWatch" | "rememberSlots">;
  sendSlots: (chatId: string, appointments: Appointment[]) => Promise<void>;
  askToWatchAgain: (chatId: string) => Promise<void>;
  now?: () => Date;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<void>;
}

function createAppointmentSearchProcessor({
  appointmentService,
  watchService,
  sendSlots,
  askToWatchAgain,
  now = () => new Date(),
}: AppointmentSearchDeps): IAppointmentSearchProcessor {
  function isActive(watch: Watch, startedAt: Date): boolean {
    return Date.parse(watch.endsAt) > startedAt.getTime();
  }

  function toSlots(appointments: Appointment[]): string[] {
    return appointments.flatMap(({ url, slots }) => slots.map((slot) => `${url} ${slot}`));
  }

  async function searchAppointments(): Promise<Appointment[]> {
    try {
      return await appointmentService.searchAppointments("covid");
    } catch (err) {
      logger.error("Scheduled search failed", { error: errorMessage(err) });
      return [];
    }
  }

  async function searchAppointmentsForWatchers(startedAt: Date): Promise<Appointment[]> {
    const watches = await watchService.getWatches();
    const hasWatchers = watches.some((watch) => isActive(watch, startedAt));
    return hasWatchers ? searchAppointments() : [];
  }

  async function sendNewSlots(watch: Watch, appointments: Appointment[]): Promise<void> {
    const slots = toSlots(appointments);
    const newSlots = slots.filter((slot) => !watch.sentSlots.includes(slot));
    if (newSlots.length === 0) return;
    await sendSlots(watch.chatId, appointments);
    await watchService.rememberSlots(watch, newSlots);
  }

  // Asks first, so that a watch is only deleted once its user has been told.
  async function endWatch(watch: Watch): Promise<void> {
    await askToWatchAgain(watch.chatId);
    await watchService.endWatch(watch);
  }

  // One user's failure must not stop the messages to the others.
  async function updateWatch(
    watch: Watch,
    appointments: Appointment[],
    startedAt: Date
  ): Promise<void> {
    try {
      if (isActive(watch, startedAt)) return await sendNewSlots(watch, appointments);
      await endWatch(watch);
    } catch (err) {
      logger.warn("Could not update a watch", { error: errorMessage(err) });
    }
  }

  async function execute(job: Queue.Job): Promise<void> {
    const startedAt = now();
    const appointments = await searchAppointmentsForWatchers(startedAt);
    // Read again, because users may have stopped or restarted their watch during the search.
    const watches = await watchService.getWatches();
    for (const watch of watches) {
      await updateWatch(watch, appointments, startedAt);
    }
    logger.info(`Job ${job.id}: ${watches.length} watches, ${appointments.length} slots found`);
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
