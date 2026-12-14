import type Queue from "bull";
import type { Appointment, AppointmentService } from "../../services/appointment";
import { logger } from "../../services/logger";

export type AppointmentSearchDeps = {
  appointmentService: Pick<AppointmentService, "searchVaccinationAppointments">;
  broadcast: (msg: string) => Promise<void>;
  today?: () => string;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<number>;
}

export function formatAppointment({ date, placeName, url }: Appointment): string {
  return `📆 Available slots found at <i>${placeName}</i> on <b>${date}</b>: ${url}`;
}

function isoToday(): string {
  return new Date().toISOString().split("T")[0] as string;
}

// Searches for appointments from today on and tells every subscriber about each place with a free date.
function createAppointmentSearchProcessor({
  appointmentService,
  broadcast,
  today = isoToday,
}: AppointmentSearchDeps): IAppointmentSearchProcessor {
  async function execute(job: Queue.Job): Promise<number> {
    const appointments = await appointmentService.searchVaccinationAppointments(today());
    const available = appointments.filter((appointment) => appointment.date);
    for (const appointment of available) {
      await broadcast(formatAppointment(appointment));
    }
    logger.info(`Job ${job.id}: ${available.length} of ${appointments.length} places have slots`);
    return available.length;
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
