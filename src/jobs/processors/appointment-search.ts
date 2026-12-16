import type Queue from "bull";
import type { Appointment, AppointmentService } from "../../services/appointment";
import { logger } from "../../services/logger";

export type AppointmentSearchDeps = {
  appointmentService: Pick<AppointmentService, "searchVaccinationAppointments">;
  broadcast: (msg: string) => Promise<void>;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<number>;
}

export function formatAppointment({ practiceName, start, url }: Appointment): string {
  return `📆 Available slot found at <i>${practiceName}</i> on <b>${start}</b>: ${url}`;
}

// Searches for appointments and sends the earliest slots to all subscribers, in one message.
function createAppointmentSearchProcessor({
  appointmentService,
  broadcast,
}: AppointmentSearchDeps): IAppointmentSearchProcessor {
  async function execute(job: Queue.Job): Promise<number> {
    const appointments = await appointmentService.searchVaccinationAppointments();
    if (appointments.length > 0) {
      await broadcast(appointments.map(formatAppointment).join("\n"));
    }
    logger.info(`Job ${job.id}: ${appointments.length} slots found`);
    return appointments.length;
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
