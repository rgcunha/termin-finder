# Termin Finder roadmap

> The plan between the intents and the changes: milestones → phases → stubs, each stub one PR. Only the next one or two stubs carry detail; the rest stay one line.
> Stages aren't written here: `/js-harness:roadmap show` derives each stub's stage from the change folder that names it (`Roadmap: <key>`). The Status column stays empty, or says `cut: <reason>`.
> Profile is how much process a stub needs: `full` (spec + plan), `lean` (plan only), `none` (no change folder), or empty for the project's profile. This file changes only when the plan does.

## M1 Preventive services

Users see which check-ups public insurance covers for them, find a free appointment and are reminded next time. Reached when the whole flow works in Telegram with a local Docker Compose setup. Timebox: half a day.

### Phase 1.1 Check-ups

Intent: docs/intents/preventive-checkups.md

| Key | Spec                                                                                                                                                                                                                                                                   | Profile | Depends on | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- | ------ |
| P01 | Choose a service in `/termin` and `/watch`: skin cancer screening, general check-up, dentist or COVID-19 vaccination. A search that finds nothing offers to keep looking for that service. A service without practices yet replies with a Doctolib search link         | lean    | —          |        |
| P02 | Kotlin health profile service with Postgres that stores, returns and deletes a user's age group and check-up dates, and says which check-ups are covered now, or from when. Includes authentication between the services, Docker Compose and CI. Its first user is P03 | lean    | —          |        |
| P03 | `/checkups`: consent, questions, overview with a search for each covered check-up, "I've been" and "Change answers". `/stop` also deletes the answers                                                                                                                  | lean    | P01, P02   |        |
| P04 | Reminders: users can ask for a message when a check-up is covered again. First to drop if time runs out                                                                                                                                                                | lean    | P03        |        |

P01 and P02 don't depend on each other. P03 completes the demo.

## Change log

- 2026-12-17: roadmap created from `docs/intents/preventive-checkups.md`. All stubs are `lean` although they touch product rules and health data: the user's call, because of the half-day timebox and test-only data.
- 2026-12-17: P02 becomes a health profile service that doesn't depend on Telegram. Same scope; use by other apps and FHIR are listed under "Later" in the intent.
