import type Queue from "bull";
import type { ServiceId } from "../../config/preventive-services";
import type { Appointment, AppointmentService } from "../../services/appointments/appointment";
import type { Watch, WatchService } from "../../services/appointments/watch";
import { errorMessage, logger } from "../../services/logger";

export type AppointmentSearchDeps = {
  appointmentService: Pick<AppointmentService, "searchAppointments">;
  watchService: Pick<WatchService, "getWatches" | "endWatch" | "rememberSlots">;
  sendSlots: (chatId: string, serviceId: ServiceId, appointments: Appointment[]) => Promise<void>;
  askToWatchAgain: (chatId: string, serviceId: ServiceId) => Promise<void>;
  now?: () => Date;
};

export interface IAppointmentSearchProcessor {
  execute(job: Queue.Job): Promise<void>;
}

type AppointmentsByService = Map<ServiceId, Appointment[]>;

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

  // Two practices can have a slot at the same time, so the address is part of the key.
  function toSlotKey({ url }: Appointment, slot: string): string {
    return `${url} ${slot}`;
  }

  function toNewSlotKeys(appointment: Appointment): string[] {
    return (appointment.newSlots ?? []).map((slot) => toSlotKey(appointment, slot));
  }

  function markNewSlots(watch: Watch, appointments: Appointment[]): Appointment[] {
    return appointments.map((appointment) => ({
      ...appointment,
      newSlots: appointment.slots.filter(
        (slot) => !watch.sentSlots.includes(toSlotKey(appointment, slot))
      ),
    }));
  }

  async function searchAppointments(serviceId: ServiceId): Promise<Appointment[]> {
    try {
      return await appointmentService.searchAppointments(serviceId);
    } catch (err) {
      logger.error(`Scheduled search for ${serviceId} failed`, { error: errorMessage(err) });
      return [];
    }
  }

  // Like the practices of a service, the services are searched one at a time.
  async function searchWatchedServices(startedAt: Date): Promise<AppointmentsByService> {
    const watches = await watchService.getWatches();
    const activeWatches = watches.filter((watch) => isActive(watch, startedAt));
    const serviceIds = [...new Set(activeWatches.map(({ serviceId }) => serviceId))];
    const entries = await Array.fromAsync(
      serviceIds,
      async (serviceId) => [serviceId, await searchAppointments(serviceId)] as const
    );
    return new Map(entries);
  }

  async function sendNewSlots(watch: Watch, appointments: Appointment[]): Promise<void> {
    const markedAppointments = markNewSlots(watch, appointments);
    const newSlotKeys = markedAppointments.flatMap(toNewSlotKeys);
    if (newSlotKeys.length === 0) return;
    // In the first message every slot is new, so marks would say nothing.
    const isFirstMessage = watch.sentSlots.length === 0;
    const appointmentsToSend = isFirstMessage ? appointments : markedAppointments;
    await sendSlots(watch.chatId, watch.serviceId, appointmentsToSend);
    await watchService.rememberSlots(watch, newSlotKeys);
  }

  // Asks first, so that a watch is only deleted once its user has been told.
  async function endWatch(watch: Watch): Promise<void> {
    await askToWatchAgain(watch.chatId, watch.serviceId);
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
    const appointmentsByService = await searchWatchedServices(startedAt);
    // Read again, because users may have stopped or restarted their watch during the search.
    const watches = await watchService.getWatches();
    for (const watch of watches) {
      const appointments = appointmentsByService.get(watch.serviceId) ?? [];
      await updateWatch(watch, appointments, startedAt);
    }
    logger.info(
      `Job ${job.id}: ${watches.length} watches, ${appointmentsByService.size} services searched`
    );
  }

  return { execute };
}

export default createAppointmentSearchProcessor;
