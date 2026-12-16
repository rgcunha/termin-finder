import type Queue from "bull";
import type { Appointment, AppointmentService } from "../../services/appointment";
import { errorMessage, logger } from "../../services/logger";
import { formatAppointments } from "../../services/message";
import { DAY_MS, type Watch, type WatchService } from "../../services/watch";

export type AppointmentSearchDeps = {
  appointmentService: AppointmentService;
  watchService: Pick<WatchService, "getWatches" | "stopWatch">;
  sendMessage: (chatId: string, text: string) => Promise<void>;
  now?: () => Date;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<void>;
}

const ENDED_MESSAGE =
  "⌛ Your 7-day check has ended without finding a free slot. Send /watch to start again.";

// Runs once a day. Searches once for everyone watching, and ends a watch when there are slots or
// when it would be over before the next run. The user gets a message either way.
function createAppointmentSearchProcessor({
  appointmentService,
  watchService,
  sendMessage,
  now = () => new Date(),
}: AppointmentSearchDeps): IAppointmentSearchProcessor {
  async function search(): Promise<Appointment[]> {
    try {
      return await appointmentService.searchVaccinationAppointments();
    } catch (err) {
      logger.error("Daily search failed", { error: errorMessage(err) });
      return [];
    }
  }

  // A watch is only deleted once its user has been told.
  async function endWatch(watch: Watch, text: string): Promise<void> {
    try {
      await sendMessage(watch.chatId, text);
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
      if (isActive(watch) && appointments.length > 0) {
        await endWatch(watch, formatAppointments(appointments));
      } else if (Date.parse(watch.endsAt) <= startedAt + DAY_MS) {
        await endWatch(watch, ENDED_MESSAGE);
      }
    }
    logger.info(`Job ${job.id}: ${watches.length} watches, ${appointments.length} slots found`);
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
