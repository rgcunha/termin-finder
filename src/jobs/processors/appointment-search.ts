import type Queue from "bull";
import type { Appointment, AppointmentService } from "../../services/appointment";
import { errorMessage, logger } from "../../services/logger";
import { formatAppointments } from "../../services/message";
import type { Watch, WatchService } from "../../services/watch";

export type AppointmentSearchDeps = {
  appointmentService: AppointmentService;
  watchService: Pick<WatchService, "getWatches" | "endWatch" | "rememberSlots">;
  sendSlots: (chatId: string, text: string) => Promise<void>;
  askToWatchAgain: (chatId: string) => Promise<void>;
  now?: () => Date;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<void>;
}

// Searches once for everyone watching and sends them the slots, unless none of
// them are new. When a watch is over, asks its user whether to watch again.
function createAppointmentSearchProcessor({
  appointmentService,
  watchService,
  sendSlots,
  askToWatchAgain,
  now = () => new Date(),
}: AppointmentSearchDeps): IAppointmentSearchProcessor {
  async function search(): Promise<Appointment[]> {
    try {
      return await appointmentService.searchVaccinationAppointments();
    } catch (err) {
      logger.error("Scheduled search failed", { error: errorMessage(err) });
      return [];
    }
  }

  async function sendNewSlots(watch: Watch, appointments: Appointment[]): Promise<void> {
    const slots = appointments.flatMap(({ url, starts }) =>
      starts.map((start) => `${url} ${start}`)
    );
    const newSlots = slots.filter((slot) => !watch.sentSlots.includes(slot));
    if (newSlots.length === 0) return;
    await sendSlots(watch.chatId, formatAppointments(appointments));
    await watchService.rememberSlots(watch, newSlots);
  }

  // A watch is only deleted once its user has been told.
  async function endWatch(watch: Watch): Promise<void> {
    await askToWatchAgain(watch.chatId);
    await watchService.endWatch(watch);
  }

  async function execute(job: Queue.Job): Promise<void> {
    const startedAt = now().getTime();
    const isActive = (watch: Watch) => Date.parse(watch.endsAt) > startedAt;
    const hasWatchers = (await watchService.getWatches()).some(isActive);
    const appointments = hasWatchers ? await search() : [];

    // Read again, because users may have stopped or restarted their watch during the search.
    const watches = await watchService.getWatches();
    for (const watch of watches) {
      try {
        if (!isActive(watch)) await endWatch(watch);
        else await sendNewSlots(watch, appointments);
      } catch (err) {
        logger.warn("Could not update a watch", { error: errorMessage(err) });
      }
    }
    logger.info(`Job ${job.id}: ${watches.length} watches, ${appointments.length} slots found`);
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
