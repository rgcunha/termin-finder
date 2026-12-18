# 005 – Virus trends: Plan

- **Status:** Done
- **Intent:** docs/intents/virus-trends.md
- **Roadmap:** V01
- **Timebox:** 4 hours (the intent's). Five tasks, about 3½ hours including review. If time runs out, Cut says what goes first

## Acceptance criteria

"Virus" means COVID-19, flu or RSV. They come from the RKI's AMELAG data, file `amelag_einzelstandorte.tsv`, types `SARS-CoV-2`, `Influenza A`, `Influenza B` and `RSV A/B`. "Berlin" means the plants in that data with `bundesland` `BE`: today Ruhleben, Schönerlinde and Waßmannsdorf. A "trend" is one of: rising, falling, steady, hardly detectable, or no recent data.

- AC-1: WHEN a user sends `/trends` and trends are stored THE bot SHALL reply with:
  - one line per virus, in the order COVID-19, flu, RSV, each with its trend;
  - the latest measurement date across all three;
  - a source line that names the Robert Koch Institute (AMELAG, CC BY 4.0) and links to the data;
  - what public insurance covers for the three vaccinations (COVID-19 and RSV from 75, flu from 60, and all three for some people below), with a link to the G-BA's vaccination directive.

  Under it SHALL be one button per virus, "🔎 Find a … vaccination", which works like choosing that service in `/termin`.
- AC-2: THE trend of a type SHALL compare two values of the smoothed load (`vorhersage`): the one on each plant's latest measurement date, and the one 7 days before. Both values SHALL be summed over Berlin's plants and weighted by `einwohner`. A plant with a lab change (`laborwechsel` `ja`) in those 7 days SHALL be left out. The trend SHALL be:
  - rising at +20 % or more;
  - falling at −20 % or less;
  - steady otherwise.

  Flu SHALL take the stronger of its two types, in the order rising, steady, falling, hardly detectable. So flu is rising when influenza A or B is rising, as the intent decided.
- AC-3: WHEN at least half of Berlin's plants with a usable week (AC-2) report their latest measurement of a type below the limit of quantification (`unter_bg` `ja`) THE trend of that type SHALL be "hardly detectable".
- AC-4: WHEN a virus's latest measurement in Berlin is more than 21 days old at the time the bot replies THE trend SHALL be "no recent data".
- AC-5: WHEN no trends are stored THE bot SHALL say it doesn't have them yet and to try again later, without buttons.
- AC-6: Every day at 07:00 Berlin time, and once when the worker starts without stored trends, THE worker SHALL:
  - download the AMELAG file;
  - keep only Berlin's rows of the last 5 weeks;
  - work out the trends and store them in Redis for 8 days, replaced at each run.

  WHEN the download or parsing fails THE job SHALL try twice more with growing delays, then give up until the next run. It SHALL keep the trends stored before, and log the error without the data. Tests SHALL NOT reach GitHub.
- AC-7: `/termin` SHALL list the check-ups first and then the vaccinations: skin cancer screening, general check-up, dentist check-up, COVID-19, flu and RSV vaccination. Each button SHALL say how many practices the bot searches ("· 3 practices"), or "· Doctolib link" when it has none. Choosing flu or RSV SHALL reply as for any service without practices, with a Doctolib search link for Berlin. Every Doctolib search link, COVID-19's included, SHALL search Berlin.
- AC-8: `/watch` SHALL list only services with practices, so neither flu nor RSV.
- AC-9: `/start` SHALL describe the bot as finding check-ups and vaccinations (not only COVID-19 vaccinations) and list `/trends`. The reply to an outdated button SHALL mention `/trends`. `/trends` SHALL store nothing about the user.

## UI states

Telegram messages only. `[ ]` is a button, one per row. The example uses the real data of 6 December 2026.

| State           | Message                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trends          | 🦠 Virus trends in Berlin's wastewater, measured up to Sun 6 Dec:<br>• COVID-19: ↗ rising<br>• Flu: ↗ rising<br>• RSV: hardly detectable<br>Source: Robert Koch Institute, AMELAG wastewater surveillance (CC BY 4.0): https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG<br>Public insurance covers COVID-19 and RSV vaccination from 75, flu vaccination from 60, and all three for some people below: https://www.g-ba.de/richtlinien/60/<br>`[🔎 Find a COVID-19 vaccination]` `[🔎 Find a flu vaccination]` `[🔎 Find an RSV vaccination]` |
| No recent data  | The same, with "• RSV: no recent data" for that virus                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Not ready       | I don't have the virus trends yet. Please try again later.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Flu button      | Flu vaccination: I don't know any practices for this yet. You can look on Doctolib: https://www.doctolib.de/search?… (as for the general check-up today)                                                                                                                                                                                                                                                                                                                                                                                                         |
| COVID-19 button | As choosing COVID-19 vaccination in `/termin` today: free slots with booking links, or the offer to keep looking                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

- Every button is shown whatever the trend: the bot offers a search, it doesn't recommend one.
- Only arrows and words, no numbers: the intent rules out figures and charts. Falling is "↘ falling", steady is "→ steady".

## Approach

The AMELAG file is about 60 MB, and the RKI updates it weekly, so no user should wait for it to download:

- A daily worker job streams the file, keeps Berlin's last 5 weeks of the four types, works out a trend for each and stores the result in Redis.
- `/trends` only reads Redis.

The vaccination buttons reuse the existing `termin:<service>` buttons, so flu and RSV become two more services without practices. Their reply is the existing "no practices" one. What insurance covers for them is said in `/trends`, as `/checkups` does for check-ups, so `/termin` stays free of coverage notes for every service.

The RKI publishes no trend label, so the bot applies its own rule to the RKI's smoothed curve (AC-2):

- **Why 7 days:** most plants measure once or twice a week, so a week always spans fresh measurements.
- **Why ±20 %:** in quiet weeks of autumn 2026, Berlin's week-on-week ratio stayed between 0.97 and 1.16. In the rise of late November it reached 1.27–1.89.

A type at the limit of quantification has a flat curve. RSV and influenza B in December 2026 are examples. That flat curve would read "steady", so it's shown as "hardly detectable" instead (AC-3).

## Technical design

```mermaid
sequenceDiagram
  participant W as Worker (trends job, 07:00)
  participant G as GitHub (AMELAG file)
  participant R as Redis
  participant B as Bot
  participant U as User
  W->>G: GET amelag_einzelstandorte.tsv (stream)
  G-->>W: rows, Berlin's last 5 weeks kept
  W->>R: set termin-finder:trends (8 days)
  U->>B: /trends
  B->>R: get termin-finder:trends
  R-->>B: trends
  B-->>U: one line per virus + 🔎 buttons
  U->>B: 🔎 Find a flu vaccination (termin:flu)
  B-->>U: Doctolib link
```

### Data

- **`src/clients/amelag.ts`** (`createClient({ url })`, like the other clients):
  - `getBerlinRows(since: string): Promise<AmelagRow[]>`, `since` as `YYYY-MM-DD`.
  - It streams the file with `fetch` and parses it line by line with `toAmelagRows`, so the 60 MB are never held in memory at once.
  - It keeps a row only when:
    - its `bundesland` is `BE`;
    - its `typ` is one of the four types;
    - its `datum` is on or after `since`.
  - **Columns** are found by header name. A missing column is an error.
  - `AmelagRow = { site, date, isMeasured, smoothedLoad, residents, isLabChange, isBelowLimit, virusType }`. `NA` becomes `false` or `null`, and a plant whose population is `NA` is left out.
  - **URL:** `AMELAG_URL`, by default `https://raw.githubusercontent.com/robert-koch-institut/Abwassersurveillance_AMELAG/main/amelag_einzelstandorte.tsv`. This serves the TSV itself, not a Git LFS pointer; checked on 18 Dec. `.env.test` sets a closed port, as for Doctolib.
  - Timeout 120 s. Its errors name only the status.
- **`src/services/trend.ts`**:
  - pure `toTrends(rows): Trends`, where:
    - `Trends = { viruses: { virusId: VirusId; trend: Trend; measuredOn: string | null }[] }`;
    - `VirusId = "covid" | "flu" | "rsv"`;
    - `Trend = "rising" | "falling" | "steady" | "low" | "unknown"`.
  - `measuredOn` is the latest measurement date as an ISO date (`YYYY-MM-DD`). It is null when there's none.
  - Flu combines its two types as in AC-2.
- **`src/services/trends.ts`** (`createTrendService({ amelagClient, redisClient, now })`):
  - `updateTrends()` fetches the rows since 5 weeks ago, works out the trends and stores `termin-finder:trends` for 8 days.
  - `getTrends()` reads it.
  - The key holds no user data.

### Bot

- **`src/services/trends-reply.ts`**: `toTrendsReply(trends: Trends | null, now: Date): Reply`.
  - It applies the 21-day rule when it replies (AC-4).
  - It returns the text and the three buttons (`termin:covid`, `termin:flu`, `termin:rsv`), or the "not ready" reply.
- **`bot.ts`**:
  - `bot.command("trends", …)` calls `commands.trends()`, like every other command. `commands.ts` gains `trendService` and `now` dependencies and builds the reply with `toTrendsReply`.
  - No new button handler: `termin:flu` and `termin:rsv` go through the existing `onServiceButton("termin", search)`.
  - `rejectButton` mentions `/trends`.
- **`preventive-services.ts`**:
  - `ServiceId` gains `"flu" | "rsv"`.
  - `CheckupId` becomes an explicit `"skin" | "checkup" | "dentist"`, instead of every service but covid, so flu and RSV don't become check-ups.
  - Search links:
    - `https://www.doctolib.de/search?insuranceSector=public&keyword=grippeimpfung&location=berlin`
    - `…&keyword=rsv-impfung&location=berlin`

    Both answer 200, checked on 18 Dec. If one shows no results in the demo, it falls back to `https://www.doctolib.de/allgemeinmedizin/berlin?insuranceSector=public`.
- **`commands.ts`**:
  - `termin()` labels each button with `appointmentService.countPractices(serviceId)` ("· 2 practices", "· 1 practice") or "· Doctolib link". `countPractices` replaces `hasPractices`, which becomes `countPractices(id) > 0` at its callers.
  - `watch()` lists only services with practices, without counts.
  - `start()` says "preventive check-ups and vaccinations" and lists `/trends`.
  - The order of the list is the order of `preventiveServices`, which T4 sets to check-ups first, then COVID-19, flu, RSV.
  - COVID-19's `searchUrl` changes from Germany to Berlin (`…&location=berlin`), like the others.

### Trends job

- **`src/jobs/processors/trends.ts`**:
  - `execute()` calls `trendService.updateTrends()`.
  - A failure is logged (type and status only) and rethrown, so Bull retries it and Redis keeps the old trends.
- **`schedules.ts`**: `TRENDS_SCHEDULE = { cron: "0 7 * * *", tz: TIME_ZONE }`.
- **`worker.ts`**:
  - a `trends` queue on that schedule, with `attempts: 3` and exponential backoff from 1 minute;
  - at start, one immediate job when `getTrends()` returns nothing.

  The worker only wires the queue; the decision is tested in the service.
- **`compose.yaml`**: no new setting; the worker already reads `.env`, where `AMELAG_URL` is optional.

## Alternatives rejected

- **Download when a user asks, cached for 24 hours** (as the intent first said): the first user of the day would wait for 60 MB, longer than Telegram waits for a webhook answer. The daily job keeps the "at most once a day" limit without that wait. The intent is amended to match.
- **The combined `Influenza A+B` type:** in December 2026 it lags behind a rise of influenza A while B is flat, so it says less than "rising when A or B is rising".
- **The national curve (`amelag_aggregierte_kurve.tsv`, 150 KB):** much smaller, but the intent is about Berlin. Kept in Cut.
- **A guard key against repeated downloads when the worker restarts in a loop:** retries are capped at 3. A restart loop is a bigger problem that the logs show anyway.
- **One button for a list of vaccinations:** the intent decided on one button per virus.
- **Hiding flu and RSV from `/watch` by name:** listing only services with practices is the general rule behind it. It also hides the general check-up and dentist, which have no practices either and only ever replied with a Doctolib link there. The PR says so.

## Risks

- **Riskiest step: streaming and parsing 60 MB in Bun against the real format** (NA values, `unter_bg`, header names). T1 parses a fixture cut from the real file. T2 streams it against a local server and runs the client once against the real URL. That run touches neither Telegram nor Doctolib.
- **The file's format changes** (columns, type names): a missing column fails the job, which keeps the old trends until they expire after 8 days.
- **The bot's rule could disagree with the RKI's weekly report.** The rule and its reasons are in this plan and the README. The README names the RKI's report as the place for the full picture.
- **Coverage wording:** checked in T3 against the G-BA directive (Anlage 1, in force since 29 Oct 2026), on 18 Dec 2026. The plan assumed COVID-19 needed no note; the directive makes it a standard vaccination from 75 only, so the line names all three.
- **No medical advice:** the message states the data, and offers the same searches in the same words whatever the trend. Review checks the wording.

## Changed files

- `src/clients/amelag.ts` (new), `src/clients/__tests__/amelag.test.ts`, `src/clients/__tests__/fixtures/amelag.tsv` (new)
- `src/services/trend.ts`, `src/services/trends.ts`, `src/services/trends-reply.ts` (new), each with a test
- `src/services/bot.ts`, `src/services/commands.ts`, `src/services/appointment.ts` (`countPractices`), `src/config/preventive-services.ts`
- `src/jobs/processors/trends.ts` (new) and its test, `src/jobs/schedules.ts` and its test, `src/jobs/worker.ts` (no test; it only wires queues)
- `docs/intents/virus-trends.md` (amended, see Decisions), `.env.example`, `.env.test`, `compose.yaml`, `README.md`

## Tasks

- [x] **T1 – `/trends` for COVID-19, from fixture to reply:**
  - a fixture cut from the real file;
  - `toAmelagRows`;
  - `toTrends` for SARS-CoV-2 (rising, falling, steady, lab change);
  - `updateTrends` and `getTrends` with a fake row source and `fake-redis`;
  - `toTrendsReply` with the COVID-19 line, source and button, and the "not ready" reply;
  - the command in `bot.ts`.

  Covers AC-1, AC-2, AC-5. Tests: `amelag.test.ts` (parsing), `trend.test.ts`, `trends.test.ts`, `trends-reply.test.ts`, `bot.test.ts`.
- [x] **T2 – Daily download:**
  - the streaming `getBerlinRows` against a local `Bun.serve` with the fixture, plus one run against the real URL;
  - the trends job with retries, its schedule and the start-up run;
  - `AMELAG_URL`.

  Covers AC-6. Tests: `amelag.test.ts`, `trends.test.ts`, `processors/__tests__/trends.test.ts`, `schedules.test.ts`.
- [x] **T3 – Flu and RSV trends:**
  - influenza A and B combined as in AC-2, and RSV;
  - "hardly detectable";
  - "no recent data" when the bot replies;
  - all three lines and buttons;
  - the coverage line for all three vaccinations, checked against the G-BA.

  Covers AC-1, AC-2, AC-3, AC-4. Tests: `trend.test.ts`, `trends-reply.test.ts`.
- [x] **T4 – Flu and RSV in `/termin`, and a consistent service list:**
  - the two services with Berlin Doctolib links, and COVID-19's link moved to Berlin;
  - check-ups first, then vaccinations, each button with its number of practices or "Doctolib link";
  - `CheckupId` made explicit;
  - `/watch` lists only services with practices.

  Covers AC-7, AC-8. Tests: `commands.test.ts`, `bot.test.ts`.
- [x] **T5 – Docs and demo:**
  - `/start` ("check-ups and vaccinations", `/trends`) and the outdated-button reply;
  - README: the command, the trend rule, the source and licence, configuration;
  - the intent amended.

  👤 The owner does the demo run in Telegram (done on 18 Dec 2026: all steps worked). Covers AC-9. Tests: `commands.test.ts`, `bot.test.ts`.

## Decisions

- **Four points of the intent change with this plan.** All are amended in T5:
  - The trends stay in Redis for 8 days, replaced daily, not "24 hours". A failed download then still leaves the last trends.
  - The message gives the date of the latest measurement, not "the week". Plants and viruses are measured on different days.
  - What insurance covers for the vaccinations is said in `/trends`, not in the reply to their search: `/termin` gives no coverage notes for any service (the owner's choice, for consistency). COVID-19 gets a note too (see below).
  - `/termin` shows each service's number of practices, and `/watch` lists only services with practices.
- **The streaming client came with T1**, because the trend service needs a default client to be built. T2 adds its test against a local server. `getBerlinRows` takes the start date as `YYYY-MM-DD`, the format of the file's dates.
- **No `updateTrendsIfMissing`:** at start, the worker queues one job when `getTrends()` returns nothing, so that this run gets the queue's retries too. `getTrends` returning null is tested in the trend service; the worker only wires it.
- **The run against the real file** (T2, 18 Dec) took 8.5 s and 8 MB of heap. It kept 288 Berlin rows from 13 Nov, and found COVID-19 rising, measured up to 6 Dec.
- **COVID-19 gets a coverage note too** (T3): the G-BA's directive in force since 29 Oct 2026 covers COVID-19 vaccination as a standard vaccination from 75, and below that only for some people. The intent and the plan had assumed it was covered for every adult. The line in `/trends` now names all three vaccinations; the intent is amended in T5.
- **`toTrendsReply` takes `now`**, and `commands.ts` gains a `now` dependency, so that the 21-day rule is tested with a fixed date. `/trends` first lived in `bot.ts` and moved to `commands.ts` in the simplify pass, so that the bot only routes.
- **The 21-day rule counts Berlin calendar days**, so a reply doesn't change with the hour (found by the acceptance verifier).
- **`/watch` stops offering the general check-up and dentist,** which have no practices (AC-8): the owner's choice.
- **Consistency fixes the owner asked for along the way** (AC-7, AC-9): practice counts on the `/termin` buttons, check-ups before vaccinations, 🔎 for every search button, COVID-19's Doctolib link in Berlin, and `/start` no longer naming only COVID-19 vaccinations.

## Cut

If time runs out, in this order:

1. T4's `/watch` change: flu and RSV would show the Doctolib link in `/watch` too, like the general check-up today.
2. The lab-change exclusion in AC-2: there was none in Berlin in the last 5 weeks.
3. Berlin only: fall back to the national curve (150 KB, a simpler client), and say "Germany" in the message.
