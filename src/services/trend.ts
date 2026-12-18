import type { AmelagRow, VirusType } from "../clients/amelag";

export type VirusId = "covid";
export type Trend = "rising" | "falling" | "steady" | "low" | "unknown";
// `measuredOn` is the latest measurement in Berlin (YYYY-MM-DD), null without one.
export type VirusTrend = { virusId: VirusId; trend: Trend; measuredOn: string | null };
export type Trends = { viruses: VirusTrend[] };

// Our own rule, because the RKI publishes no trend label. Most plants measure once or twice a
// week, so a week always spans fresh values. In quiet weeks of autumn 2026, Berlin's week-on-week
// ratio stayed between 0.97 and 1.16; in the rise of late November it reached 1.27 to 1.89.
const RISING_RATIO = 1.2;
const FALLING_RATIO = 0.8;
const DAY_MS = 24 * 60 * 60 * 1000;

const virusTypesById: Record<VirusId, VirusType[]> = { covid: ["SARS-CoV-2"] };

// One plant's latest measurement and its smoothed load then and 7 days before.
type SiteChange = { measuredOn: string; residents: number; load: number; loadBefore: number };

function toWeekBefore(date: string): string {
  const time = new Date(`${date}T00:00:00Z`).getTime() - 7 * DAY_MS;
  return new Date(time).toISOString().slice(0, 10);
}

function toLatestMeasured(siteRows: AmelagRow[]): AmelagRow | undefined {
  const measuredRows = siteRows.filter((row) => row.isMeasured && row.smoothedLoad !== null);
  return measuredRows.toSorted((a, b) => b.date.localeCompare(a.date))[0];
}

// A lab change makes a step in the curve, so such a plant says nothing about this week.
function toSiteChange(siteRows: AmelagRow[]): SiteChange | null {
  const latest = toLatestMeasured(siteRows);
  if (!latest) return null;
  const weekBefore = toWeekBefore(latest.date);
  const before = siteRows.find((row) => row.date === weekBefore);
  if (!before?.smoothedLoad) return null;
  const week = siteRows.filter((row) => row.date > weekBefore && row.date <= latest.date);
  if (week.some((row) => row.isLabChange)) return null;
  const { residents, date: measuredOn } = latest;
  return { measuredOn, residents, load: latest.smoothedLoad ?? 0, loadBefore: before.smoothedLoad };
}

function toSiteChanges(rows: AmelagRow[]): SiteChange[] {
  const rowsBySite = Map.groupBy(rows, (row) => row.site);
  return [...rowsBySite.values()].map(toSiteChange).filter((change) => change !== null);
}

function toTrend(siteChanges: SiteChange[]): Trend {
  if (siteChanges.length === 0) return "unknown";
  const load = siteChanges.reduce((sum, change) => sum + change.load * change.residents, 0);
  const loadBefore = siteChanges.reduce((sum, c) => sum + c.loadBefore * c.residents, 0);
  const ratio = load / loadBefore;
  if (ratio >= RISING_RATIO) return "rising";
  if (ratio <= FALLING_RATIO) return "falling";
  return "steady";
}

function toVirusTrend(rows: AmelagRow[], virusId: VirusId): VirusTrend {
  const virusRows = rows.filter((row) => virusTypesById[virusId].includes(row.virusType));
  const siteChanges = toSiteChanges(virusRows);
  const measuredOn =
    siteChanges
      .map((change) => change.measuredOn)
      .toSorted()
      .at(-1) ?? null;
  return { virusId, trend: toTrend(siteChanges), measuredOn };
}

export function toTrends(rows: AmelagRow[]): Trends {
  const virusIds = Object.keys(virusTypesById) as VirusId[];
  return { viruses: virusIds.map((virusId) => toVirusTrend(rows, virusId)) };
}
