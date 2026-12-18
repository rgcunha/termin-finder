import type { Coverage, Profile } from "../../clients/health-profile";
import { type CheckupId, isCheckupId, preventiveServices } from "../../config/preventive-services";
import { formatCoverages } from "../message";
import type { Button, Reply } from "../reply";

export function toConsentReply(): Reply {
  const text = [
    "🩺 I can show which check-ups public insurance covers for you, and from when.",
    "For that I store your age group and the year you last had each check-up, until you send /stop.",
    "This is a test version: please don't enter real health data.",
  ].join(" ");
  const buttons = [
    { text: "I agree", action: "checkups:agree" },
    { text: "No thanks", action: "checkups:decline" },
  ];
  return { text, buttons };
}

export function toFindButton(checkupId: CheckupId): Button {
  const name = preventiveServices[checkupId].name.toLowerCase();
  return { text: `🔎 Find a ${name}`, action: `termin:${checkupId}` };
}

// Only for check-ups covered now: the bot is about what insurance pays for.
function toCheckupButtons({ checkupId }: Coverage): Button[] {
  const name = preventiveServices[checkupId].name.toLowerCase();
  return [toFindButton(checkupId), { text: `✅ I've had my ${name}`, action: `been:${checkupId}` }];
}

// 🔕 for every reminder, so that one stays cancellable whatever its coverage is now.
// 🔔 only when there's a date to wait for: the bot can't know when someone turns 35.
function toReminderButtons({ checkupId, coveredFrom }: Coverage, reminders: CheckupId[]): Button[] {
  const name = preventiveServices[checkupId].name.toLowerCase();
  if (reminders.includes(checkupId)) {
    return [{ text: `🔕 No reminder for the ${name}`, action: `unremind:${checkupId}` }];
  }
  if (!coveredFrom) return [];
  return [{ text: `🔔 Remind me when the ${name} is covered`, action: `remind:${checkupId}` }];
}

function toOverviewButtons(coverages: Coverage[], reminders: CheckupId[]): Button[] {
  const coveredNow = coverages.filter((coverage) => coverage.coveredNow);
  return [
    ...coveredNow.flatMap(toCheckupButtons),
    ...coverages.flatMap((coverage) => toReminderButtons(coverage, reminders)),
    { text: "Change answers", action: "checkups:change" },
  ];
}

export function toOverviewReply(
  { ageGroup, reminders = [] }: Profile,
  coverages: Coverage[]
): Reply {
  // The service may know check-ups that this version of the bot doesn't.
  const knownCoverages = coverages.filter(({ checkupId }) => isCheckupId(checkupId));
  const text = formatCoverages(ageGroup, knownCoverages, reminders);
  return { text, buttons: toOverviewButtons(knownCoverages, reminders) };
}
