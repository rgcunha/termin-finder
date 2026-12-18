// The RKI's wastewater surveillance (AMELAG): open data under CC BY 4.0, updated weekly.
export const AMELAG_SOURCE_URL =
  "https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG";
const DEFAULT_URL =
  "https://raw.githubusercontent.com/robert-koch-institut/Abwassersurveillance_AMELAG/main/amelag_einzelstandorte.tsv";
// The file is about 60 MB.
const TIMEOUT_MS = 120_000;

export const virusTypes = ["SARS-CoV-2", "Influenza A", "Influenza B", "RSV A/B"] as const;
export type VirusType = (typeof virusTypes)[number];

// One plant, one day. Most days have only the smoothed curve; measured days also have a value.
export type AmelagRow = {
  site: string;
  date: string;
  virusType: VirusType;
  isMeasured: boolean;
  smoothedLoad: number | null;
  residents: number;
  isLabChange: boolean;
  isBelowLimit: boolean;
};

export interface IClient {
  // Berlin's rows from `since` (YYYY-MM-DD) on.
  getBerlinRows(since: string): Promise<AmelagRow[]>;
}

export type AmelagClientDeps = { url?: string };

const columnNames = [
  "standort",
  "bundesland",
  "datum",
  "viruslast",
  "vorhersage",
  "einwohner",
  "laborwechsel",
  "typ",
  "unter_bg",
] as const;
type Column = (typeof columnNames)[number];
type RowParser = (line: string) => AmelagRow | null;

function isVirusType(text: string): text is VirusType {
  return virusTypes.includes(text as VirusType);
}

function toIndex(headers: string[], name: Column): [Column, number] {
  const index = headers.indexOf(name);
  if (index < 0) throw new Error(`The AMELAG file has no column "${name}"`);
  return [name, index];
}

function toRow(cell: (name: Column) => string, virusType: VirusType): AmelagRow {
  const smoothedLoad = cell("vorhersage");
  return {
    site: cell("standort"),
    date: cell("datum"),
    virusType,
    isMeasured: cell("viruslast") !== "NA",
    smoothedLoad: smoothedLoad === "NA" ? null : Number(smoothedLoad),
    residents: Number(cell("einwohner")),
    isLabChange: cell("laborwechsel") === "ja",
    isBelowLimit: cell("unter_bg") === "ja",
  };
}

// Columns are found by name, so that a new column doesn't break the parser.
function createRowParser(headerLine: string): RowParser {
  const headers = headerLine.replace(/\r$/, "").split("\t");
  const indexes = new Map(columnNames.map((name) => toIndex(headers, name)));
  return (line) => {
    // Most of the 60 MB is other states: skip them before splitting the line.
    if (!line.includes("\tBE\t")) return null;
    const cells = line.replace(/\r$/, "").split("\t");
    const cell = (name: Column) => cells[indexes.get(name) ?? -1] ?? "";
    const virusType = cell("typ");
    if (cell("bundesland") !== "BE" || !isVirusType(virusType)) return null;
    return toRow(cell, virusType);
  };
}

// The first line is the header. Keeps Berlin's rows of the four virus types from `since` on.
export async function toAmelagRows(
  lines: Iterable<string> | AsyncIterable<string>,
  since: string
): Promise<AmelagRow[]> {
  const rows: AmelagRow[] = [];
  let parseRow: RowParser | null = null;
  for await (const line of lines) {
    if (!parseRow) parseRow = createRowParser(line);
    const row = parseRow(line);
    if (row && row.date >= since) rows.push(row);
  }
  return rows;
}

async function* toLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of body) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    yield* lines;
  }
  if (rest) yield rest;
}

function createClient({
  url = process.env.AMELAG_URL || DEFAULT_URL,
}: AmelagClientDeps = {}): IClient {
  // Streamed, so that the whole file is never in memory at once.
  async function getBerlinRows(since: string): Promise<AmelagRow[]> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const response = await fetch(url, { signal, headers: { "user-agent": "termin-finder-bot" } });
    if (!response.ok || !response.body) {
      throw new Error(`AMELAG download failed with status ${response.status}`);
    }
    return toAmelagRows(toLines(response.body), since);
  }

  return { getBerlinRows };
}

export const client = createClient();
export default createClient;
