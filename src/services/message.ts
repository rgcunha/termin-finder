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

function formatSlot(slot: string, isNew: boolean): string {
  const date = new Date(slot);
  const text = `• ${formatDate(date)}, ${timeFormat.format(date)}`;
  return isNew ? `${text} 🆕` : text;
}

function formatAppointment({ practiceName, slots, newSlots = [], url }: Appointment): string {
  const slotLines = slots.map((slot) => formatSlot(slot, newSlots.includes(slot)));
  return [practiceName, ...slotLines, url].join("\n");
}

export function formatAppointments(
  { name }: PreventiveService,
  appointments: Appointment[]
): string {
  return [`📆 ${name}: free slots`, ...appointments.map(formatAppointment)].join("\n\n");
}
