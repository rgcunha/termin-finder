import type { Appointment } from "./appointment";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "Europe/Berlin",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});

export function formatDate(date: Date): string {
  return dateFormat.format(date).replace(",", "");
}

function formatAppointment({ practiceName, start, url }: Appointment): string {
  const date = new Date(start);
  return `${practiceName}: ${formatDate(date)}, ${timeFormat.format(date)}\n${url}`;
}

export function formatAppointments(appointments: Appointment[]): string {
  return ["📆 Free COVID-19 vaccination slots:", ...appointments.map(formatAppointment)].join(
    "\n\n"
  );
}
