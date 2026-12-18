import type { AgeGroup, Coverage, Period } from "../clients/health-profile";
import {
  type CheckupId,
  type PreventiveService,
  preventiveServices,
} from "../config/preventive-services";
import { TIME_ZONE } from "../config/time-zone";
import type { Appointment } from "./appointments/appointment";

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

export const ageGroupNames: Record<AgeGroup, string> = {
  "18-34": "18–34",
  "35-59": "35–59",
  "60-74": "60–74",
  "75+": "75 or older",
};

// Dates without a time, such as "2026-12-17", are read as midnight UTC.
const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

// "2027" stays as it is; "2027-H1" becomes "January 2027" and "2027-H2" "July 2027".
function formatPeriod(period: Period): string {
  const [year, half] = period.split("-");
  if (!half) return year;
  return `${half === "H1" ? "January" : "July"} ${year}`;
}

// Says only what insurance covers: the bot gives no medical advice.
function formatCoverage({ coveredNow, coveredFrom, coveredFromAge }: Coverage): string {
  if (coveredNow) return "covered now";
  if (coveredFrom) return `covered again from ${formatPeriod(coveredFrom)}`;
  return `covered from age ${coveredFromAge}`;
}

function formatSource({ checkupId, sourceUrl, sourceCheckedOn }: Coverage): string {
  const checkedOn = dayFormat.format(new Date(sourceCheckedOn));
  return `• ${preventiveServices[checkupId].name}, checked on ${checkedOn}: ${sourceUrl}`;
}

function formatCoverageLine(coverage: Coverage, reminders: CheckupId[]): string {
  const line = `• ${preventiveServices[coverage.checkupId].name}: ${formatCoverage(coverage)}`;
  return reminders.includes(coverage.checkupId) ? `${line} 🔔` : line;
}

export function formatCoverages(
  ageGroup: AgeGroup,
  coverages: Coverage[],
  reminders: CheckupId[] = []
): string {
  const coverageLines = coverages.map((coverage) => formatCoverageLine(coverage, reminders));
  return [
    `🩺 What public insurance covers for you, age ${ageGroupNames[ageGroup]}:`,
    coverageLines.join("\n"),
    ["Sources:", ...coverages.map(formatSource)].join("\n"),
  ].join("\n\n");
}
