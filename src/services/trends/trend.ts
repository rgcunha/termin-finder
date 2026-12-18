import type { AmelagRow, VirusType } from "../../clients/amelag";
import type { ServiceId } from "../../config/preventive-services";

// Each virus has a vaccination service of the same ID, which its search button opens.
export type VirusId = Extract<ServiceId, "covid" | "flu" | "rsv">;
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

const virusTypesById: Record<VirusId, VirusType[]> = {
  covid: ["SARS-CoV-2"],
  flu: ["Influenza A", "Influenza B"],
  rsv: ["RSV A/B"],
};
// A virus with two types takes the stronger trend: flu is rising when influenza A or B is.
const trendStrengths: Trend[] = ["rising", "steady", "falling", "low"];

// One plant's latest measurement and its smoothed load then and 7 days before.
type SiteChange = {
  measuredOn: string;
  residents: number;
  load: number;
  loadBefore: number;
  isBelowLimit: boolean;
};
type TypeTrend = { trend: Trend; measuredOn: string | null };

function toWeekBefore(date: string): string {
  const time = new Date(`${date}T00:00:00Z`).getTime() - 7 * DAY_MS;
  return new Date(time).toISOString().slice(0, 10);
}

// A plant without a known population can't be weighted, so it's left out.
type MeasuredRow = AmelagRow & { smoothedLoad: number };

function isUsableMeasurement(row: AmelagRow): row is MeasuredRow {
  return row.isMeasured && row.smoothedLoad !== null && Number.isFinite(row.residents);
}

function toLatestMeasured(siteRows: AmelagRow[]): MeasuredRow | undefined {
  const measuredRows = siteRows.filter(isUsableMeasurement);
  return measuredRows.toSorted((a, b) => b.date.localeCompare(a.date))[0];
}

// A lab change makes a step in the curve, so such a plant says nothing about this week.
function hasLabChange(siteRows: AmelagRow[], weekBefore: string, date: string): boolean {
  const weekRows = siteRows.filter((row) => row.date > weekBefore && row.date <= date);
  return weekRows.some((row) => row.isLabChange);
}

function toSiteChange(siteRows: AmelagRow[]): SiteChange | null {
  const latest = toLatestMeasured(siteRows);
  if (!latest) return null;
  const weekBefore = toWeekBefore(latest.date);
  const loadBefore = siteRows.find((row) => row.date === weekBefore)?.smoothedLoad ?? null;
  if (loadBefore === null || hasLabChange(siteRows, weekBefore, latest.date)) return null;
  const { residents, date: measuredOn, isBelowLimit, smoothedLoad } = latest;
  return { measuredOn, residents, load: smoothedLoad, loadBefore, isBelowLimit };
}

function toSiteChanges(rows: AmelagRow[]): SiteChange[] {
  const rowsBySite = Map.groupBy(rows, (row) => row.site);
  return [...rowsBySite.values()].map(toSiteChange).filter((change) => change !== null);
}

function isBelowLimit(siteChanges: SiteChange[]): boolean {
  const belowLimitCount = siteChanges.filter((change) => change.isBelowLimit).length;
  return belowLimitCount * 2 >= siteChanges.length;
}

// A load at the limit of quantification stays flat, which would read as steady.
function toTrend(siteChanges: SiteChange[]): Trend {
  if (siteChanges.length === 0) return "unknown";
  if (isBelowLimit(siteChanges)) return "low";
  const load = siteChanges.reduce((sum, change) => sum + change.load * change.residents, 0);
  const loadBefore = siteChanges.reduce((sum, c) => sum + c.loadBefore * c.residents, 0);
  const ratio = load / loadBefore;
  if (ratio >= RISING_RATIO) return "rising";
  if (ratio <= FALLING_RATIO) return "falling";
  return "steady";
}

export function toLatestDate(dates: (string | null)[]): string | null {
  return (
    dates
      .filter((date) => date !== null)
      .toSorted()
      .at(-1) ?? null
  );
}

function toTypeTrend(rows: AmelagRow[], virusType: VirusType): TypeTrend {
  const siteChanges = toSiteChanges(rows.filter((row) => row.virusType === virusType));
  const measuredOn = toLatestDate(siteChanges.map((change) => change.measuredOn));
  return { trend: toTrend(siteChanges), measuredOn };
}

function toVirusTrend(rows: AmelagRow[], virusId: VirusId): VirusTrend {
  const typeTrends = virusTypesById[virusId].map((virusType) => toTypeTrend(rows, virusType));
  const trend = trendStrengths.find((strength) => typeTrends.some((t) => t.trend === strength));
  const measuredOn = toLatestDate(typeTrends.map((typeTrend) => typeTrend.measuredOn));
  return { virusId, trend: trend ?? "unknown", measuredOn };
}

export function toTrends(rows: AmelagRow[]): Trends {
  const virusIds = Object.keys(virusTypesById) as VirusId[];
  return { viruses: virusIds.map((virusId) => toVirusTrend(rows, virusId)) };
}
