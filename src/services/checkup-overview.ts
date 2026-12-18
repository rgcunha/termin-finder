import type { Coverage, Profile } from "../clients/health-profile";
import { isCheckupId, preventiveServices } from "../config/preventive-services";
import type { Button, Reply } from "./commands";
import { formatCoverages } from "./message";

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

// Only for check-ups covered now: the bot is about what insurance pays for.
function toCheckupButtons({ checkupId }: Coverage): Button[] {
  const name = preventiveServices[checkupId].name.toLowerCase();
  return [
    { text: `🔎 Find a ${name}`, action: `termin:${checkupId}` },
    { text: `✅ I've had my ${name}`, action: `been:${checkupId}` },
  ];
}

function toOverviewButtons(coverages: Coverage[]): Button[] {
  const coveredNow = coverages.filter((coverage) => coverage.coveredNow);
  return [
    ...coveredNow.flatMap(toCheckupButtons),
    { text: "Change answers", action: "checkups:change" },
  ];
}

export function toOverviewReply({ ageGroup }: Profile, coverages: Coverage[]): Reply {
  // The service may know check-ups that this version of the bot doesn't.
  const knownCoverages = coverages.filter(({ checkupId }) => isCheckupId(checkupId));
  const text = formatCoverages(ageGroup, knownCoverages);
  return { text, buttons: toOverviewButtons(knownCoverages) };
}
