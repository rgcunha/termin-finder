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

// Lists full hours, such as "9:00, 13:00 and 18:00".
export function formatHours(hours: number[]): string {
  return new Intl.ListFormat("en-GB").format(hours.map((hour) => `${hour}:00`));
}

function formatSlot(start: string): string {
  const date = new Date(start);
  return `• ${formatDate(date)}, ${timeFormat.format(date)}`;
}

function formatAppointment({ practiceName, starts, url }: Appointment): string {
  return [practiceName, ...starts.map(formatSlot), url].join("\n");
}

export function formatAppointments(appointments: Appointment[]): string {
  return ["📆 Free COVID-19 vaccination slots:", ...appointments.map(formatAppointment)].join(
    "\n\n"
  );
}
