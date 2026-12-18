import { AMELAG_SOURCE_URL } from "../../clients/amelag";
import { TIME_ZONE } from "../../config/time-zone";
import { formatDate } from "../message";
import type { Button, Reply } from "../reply";
import { type Trend, type Trends, toLatestDate, type VirusId, type VirusTrend } from "./trend";

const NOT_READY: Reply = { text: "I don't have the virus trends yet. Please try again later." };
// Older measurements say little about this week.
const MAX_AGE_DAYS = 21;
const DAY_MS = 24 * 60 * 60 * 1000;

const virusNames: Record<VirusId, string> = { covid: "COVID-19", flu: "Flu", rsv: "RSV" };
const vaccinationNames: Record<VirusId, string> = {
  covid: "a COVID-19 vaccination",
  flu: "a flu vaccination",
  rsv: "an RSV vaccination",
};
const trendLabels: Record<Trend, string> = {
  rising: "↗ rising",
  falling: "↘ falling",
  steady: "→ steady",
  low: "hardly detectable",
  unknown: "no recent data",
};
const SOURCE = `Source: Robert Koch Institute, AMELAG wastewater surveillance (CC BY 4.0): ${AMELAG_SOURCE_URL}`;
// G-BA vaccination directive (Schutzimpfungs-Richtlinie), Anlage 1, in force since 29 Oct 2026;
// checked on 18 Dec 2026.
const COVERAGE =
  "Public insurance covers COVID-19 and RSV vaccination from 75, flu vaccination from 60, " +
  "and all three for some people below: https://www.g-ba.de/richtlinien/60/";

function toDate(measuredOn: string): Date {
  return new Date(`${measuredOn}T12:00:00Z`);
}

// Counts Berlin calendar days, so the answer doesn't depend on the hour of the reply.
function toDaysSince(measuredOn: string, now: Date): number {
  const today = now.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
  return (toDate(today).getTime() - toDate(measuredOn).getTime()) / DAY_MS;
}

function toCurrentTrend(virusTrend: VirusTrend, now: Date): VirusTrend {
  const { measuredOn } = virusTrend;
  const isRecent = measuredOn !== null && toDaysSince(measuredOn, now) <= MAX_AGE_DAYS;
  return isRecent ? virusTrend : { ...virusTrend, trend: "unknown" };
}

// The same button as choosing the service in /termin: the bot offers a search, whatever the trend.
function toFindButton({ virusId }: VirusTrend): Button {
  return { text: `🔎 Find ${vaccinationNames[virusId]}`, action: `termin:${virusId}` };
}

function toTrendLine({ virusId, trend }: VirusTrend): string {
  return `• ${virusNames[virusId]}: ${trendLabels[trend]}`;
}

function toTitle(virusTrends: VirusTrend[]): string {
  const title = "🦠 Virus trends in Berlin's wastewater";
  const measuredOn = toLatestDate(virusTrends.map((virusTrend) => virusTrend.measuredOn));
  if (!measuredOn) return `${title}:`;
  return `${title}, measured up to ${formatDate(toDate(measuredOn))}:`;
}

function toText(virusTrends: VirusTrend[]): string {
  return [toTitle(virusTrends), ...virusTrends.map(toTrendLine), "", SOURCE, COVERAGE].join("\n");
}

export function toTrendsReply(trends: Trends | null, now: Date): Reply {
  if (!trends) return NOT_READY;
  const virusTrends = trends.viruses.map((virusTrend) => toCurrentTrend(virusTrend, now));
  return { text: toText(virusTrends), buttons: virusTrends.map(toFindButton) };
}
