import { AMELAG_SOURCE_URL } from "../clients/amelag";
import type { Button, Reply } from "./commands";
import { formatDate } from "./message";
import type { Trend, Trends, VirusId, VirusTrend } from "./trend";

const NOT_READY: Reply = { text: "I don't have the virus trends yet. Please try again later." };

const virusNames: Record<VirusId, string> = { covid: "COVID-19" };
const vaccinationNames: Record<VirusId, string> = { covid: "a COVID-19 vaccination" };
const trendLabels: Record<Trend, string> = {
  rising: "↗ rising",
  falling: "↘ falling",
  steady: "→ steady",
  low: "hardly detectable",
  unknown: "no recent data",
};

// The same button as choosing the service in /termin: the bot offers a search, whatever the trend.
function toFindButton({ virusId }: VirusTrend): Button {
  return { text: `🔎 Find ${vaccinationNames[virusId]}`, action: `termin:${virusId}` };
}

function toTrendLine({ virusId, trend }: VirusTrend): string {
  return `• ${virusNames[virusId]}: ${trendLabels[trend]}`;
}

function toTitle(virusTrends: VirusTrend[]): string {
  const title = "🦠 Virus trends in Berlin's wastewater";
  const measuredOn = virusTrends
    .map((virusTrend) => virusTrend.measuredOn)
    .toSorted()
    .at(-1);
  if (!measuredOn) return `${title}:`;
  return `${title}, measured up to ${formatDate(new Date(`${measuredOn}T12:00:00Z`))}:`;
}

function toText(virusTrends: VirusTrend[]): string {
  const source = `Source: Robert Koch Institute, AMELAG wastewater surveillance (CC BY 4.0): ${AMELAG_SOURCE_URL}`;
  return [toTitle(virusTrends), ...virusTrends.map(toTrendLine), "", source].join("\n");
}

export function toTrendsReply(trends: Trends | null): Reply {
  if (!trends) return NOT_READY;
  return { text: toText(trends.viruses), buttons: trends.viruses.map(toFindButton) };
}
