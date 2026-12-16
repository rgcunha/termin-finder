import type Queue from "bull";
import type { Appointment, AppointmentService } from "../../services/appointment";
import { errorMessage, logger } from "../../services/logger";
import { formatAppointments } from "../../services/message";
import type { Watch, WatchService } from "../../services/watch";

export type AppointmentSearchDeps = {
  appointmentService: AppointmentService;
  watchService: Pick<WatchService, "getWatches" | "stopWatch">;
  sendMessage: (chatId: string, text: string) => Promise<void>;
  askToWatchAgain: (chatId: string) => Promise<void>;
  now?: () => Date;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<void>;
}

// Searches once for everyone watching, and ends a watch when there are slots or when its time is
// over. The user either gets the slots or is asked whether to watch again.
function createAppointmentSearchProcessor({
  appointmentService,
  watchService,
  sendMessage,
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

  // A watch is only deleted once its user has been told.
  async function endWatch(watch: Watch, tellUser: () => Promise<void>): Promise<void> {
    try {
      await tellUser();
      await watchService.stopWatch(watch.userId);
    } catch (err) {
      logger.warn("Could not end a watch", { error: errorMessage(err) });
    }
  }

  async function execute(job: Queue.Job): Promise<void> {
    const startedAt = now().getTime();
    const watches = await watchService.getWatches();
    const isActive = (watch: Watch) => Date.parse(watch.endsAt) > startedAt;
    const appointments = watches.some(isActive) ? await search() : [];

    for (const watch of watches) {
      if (!isActive(watch)) {
        await endWatch(watch, () => askToWatchAgain(watch.chatId));
      } else if (appointments.length > 0) {
        await endWatch(watch, () => sendMessage(watch.chatId, formatAppointments(appointments)));
      }
    }
    logger.info(`Job ${job.id}: ${watches.length} watches, ${appointments.length} slots found`);
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
