import { type AgeGroup, ageGroups, type Period, type Profile } from "../../clients/health-profile";
import { type CheckupId, checkupIds, preventiveServices } from "../../config/preventive-services";
import { TIME_ZONE } from "../../config/time-zone";
import { ageGroupNames } from "../message";
import type { Button, Reply } from "../reply";

// The answers so far: the age group, then a period or null for each check-up in `checkupIds`.
// Buttons carry them as text, such as "35-59.2025.-", so nothing is stored before the last one.
export type Answers = { ageGroup: AgeGroup; periods: (Period | null)[] };

const NO_DATE = "-";
// "Earlier" is 3 years back, and a question shown on 31 December can be answered a year later.
const YEARS_BACK = 4;

const yearMonthFormat = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "numeric",
  timeZone: TIME_ZONE,
});

function toYearMonth(now: Date): { year: number; month: number } {
  const parts = yearMonthFormat.formatToParts(now);
  const toNumber = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: toNumber("year"), month: toNumber("month") };
}

export function toCurrentYear(now: Date): number {
  return toYearMonth(now).year;
}

export function toCurrentHalfYear(now: Date): Period {
  const { year, month } = toYearMonth(now);
  return `${year}-H${month <= 6 ? 1 : 2}`;
}

function isAgeGroup(value: string): value is AgeGroup {
  return (ageGroups as readonly string[]).includes(value);
}

function isYear(value: string, now: Date): boolean {
  if (!/^\d{4}$/.test(value)) return false;
  const year = Number(value);
  const currentYear = toCurrentYear(now);
  return year >= currentYear - YEARS_BACK && year <= currentYear;
}

function toPreviousHalfYear(now: Date): Period {
  const { year, month } = toYearMonth(now);
  return month <= 6 ? `${year - 1}-H2` : `${year}-H1`;
}

// The bot offers only the current half-year. The one before covers a question shown on
// 30 June or 31 December and answered the next day.
function isHalfYear(value: string, now: Date): boolean {
  return value === toCurrentHalfYear(now) || value === toPreviousHalfYear(now);
}

// The only check-up counted in half-years; the others count in calendar years.
function isHalfYearly(checkupId: CheckupId): boolean {
  return checkupId === "dentist";
}

export function toCurrentPeriod(checkupId: CheckupId, now: Date): Period {
  if (isHalfYearly(checkupId)) return toCurrentHalfYear(now);
  return String(toCurrentYear(now));
}

function isPeriod(value: string, checkupId: CheckupId, now: Date): boolean {
  if (value === NO_DATE) return true;
  if (isHalfYearly(checkupId)) return isHalfYear(value, now);
  return isYear(value, now);
}

// Button data comes from outside, so it must be something the bot could have sent.
export function parseAnswers(answersText: string, now: Date): Answers | null {
  const [ageGroup, ...values] = answersText.split(".");
  if (!isAgeGroup(ageGroup) || values.length > checkupIds.length) return null;
  const isValid = values.every((value, index) => isPeriod(value, checkupIds[index], now));
  if (!isValid) return null;
  return { ageGroup, periods: values.map((value) => (value === NO_DATE ? null : value)) };
}

function toAnswersText({ ageGroup, periods }: Answers): string {
  return [ageGroup, ...periods.map((period) => period ?? NO_DATE)].join(".");
}

function toAnswerButton(answersText: string, text: string, value: string): Button {
  return { text, action: `ans:${answersText}.${value}` };
}

export function toAgeQuestion(): Reply {
  const buttons = ageGroups.map((ageGroup) => ({
    text: ageGroupNames[ageGroup],
    action: `ans:${ageGroup}`,
  }));
  return { text: "How old are you?", buttons };
}

function toYearQuestion(answersText: string, checkupId: CheckupId, now: Date): Reply {
  const year = toCurrentYear(now);
  const name = preventiveServices[checkupId].name.toLowerCase();
  const recentYears = [year, year - 1, year - 2].map(String);
  const buttons = [
    ...recentYears.map((recentYear) => toAnswerButton(answersText, recentYear, recentYear)),
    toAnswerButton(answersText, "Earlier", String(year - 3)),
    toAnswerButton(answersText, "Never or don't remember", NO_DATE),
  ];
  return { text: `When did you last have a ${name}?`, buttons };
}

// An earlier half-year makes no difference: the dentist is covered once per half-year.
function toHalfYearQuestion(answersText: string, now: Date): Reply {
  const halfYear = toCurrentHalfYear(now);
  const since = halfYear.endsWith("H1") ? "1 January" : "1 July";
  const buttons = [
    toAnswerButton(answersText, "Yes", halfYear),
    toAnswerButton(answersText, "No or don't remember", NO_DATE),
  ];
  return { text: `Have you had a dentist check-up since ${since} ${toCurrentYear(now)}?`, buttons };
}

// Returns null when every question is answered.
export function toNextQuestion(answers: Answers, now: Date): Reply | null {
  const checkupId = checkupIds[answers.periods.length];
  if (!checkupId) return null;
  const answersText = toAnswersText(answers);
  if (isHalfYearly(checkupId)) return toHalfYearQuestion(answersText, now);
  return toYearQuestion(answersText, checkupId, now);
}

export function toProfile({ ageGroup, periods }: Answers): Profile {
  const lastCheckups = Object.fromEntries(
    checkupIds.flatMap((checkupId, index) => (periods[index] ? [[checkupId, periods[index]]] : []))
  );
  return { ageGroup, lastCheckups };
}
