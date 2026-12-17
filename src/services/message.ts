import type { PreventiveService } from "../config/preventive-services";
import type { Appointment } from "./appointment";
import { TIME_ZONE } from "./watch";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

export function formatDate(date: Date): string {
  return dateFormat.format(date).replace(",", "");
}

export function formatHours(hours: number[]): string {
  return new Intl.ListFormat("en-GB").format(hours.map((hour) => `${hour}:00`));
}

function formatSlot(slot: string): string {
  const date = new Date(slot);
  return `• ${formatDate(date)}, ${timeFormat.format(date)}`;
}

function formatAppointment({ practiceName, slots, url }: Appointment): string {
  return [practiceName, ...slots.map(formatSlot), url].join("\n");
}

export function formatAppointments(
  { name }: PreventiveService,
  appointments: Appointment[]
): string {
  return [`📆 ${name}: free slots`, ...appointments.map(formatAppointment)].join("\n\n");
}
