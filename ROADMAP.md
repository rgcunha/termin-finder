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
| P05 | Earlier reminders: the reminder comes 4 weeks before a check-up is covered again, says from which date an appointment counts, and its search shows only slots from that date                                                                                           | lean    | P04        |        |

P01 and P02 don't depend on each other. P03 completes the demo.

## M2 Virus trends

Users see whether COVID-19, flu and RSV are rising in Berlin's wastewater, and can go straight to a vaccination search. Reached when `/trends` works in Telegram with the local Docker Compose setup.

### Phase 2.1 Wastewater trends

Intent: docs/intents/virus-trends.md

| Key | Spec                                                                                                                                                                                                                                                                                                                                                                   | Profile | Depends on | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- | ------ |
| V01 | `/trends`: the COVID-19, flu and RSV trends in Berlin's wastewater from the RKI's open AMELAG data (rising, falling or steady, with the week and the source), fetched at most once a day and kept in Redis. Each virus has a button into its vaccination search: COVID-19 shows slots, flu and RSV are new `/termin` services with a Doctolib link and a coverage note | lean    | —          |        |
| V02 | A weekly trend message for users who ask for it, which they can end with `/stop`                                                                                                                                                                                                                                                                                       | lean    | V01        |        |

## M3 FHIR health profile

A headless, patient-centred FHIR R4 server in TypeScript on Bun for consumer-facing apps. It stores a patient's health information as FHIR resources, created directly or imported from an International Patient Summary (IPS 2.0.1), validates them against the IPS profiles, generates an IPS on request, and doesn't depend on any use case. It runs next to the Kotlin service, which stays unchanged. Reached when an IPS example can be imported, its resources read and searched, a resource created directly, an IPS generated and the patient deleted, with the local Docker Compose setup. Timebox: 1–2 days, a wish; the whole phase is closer to 3–4.

### Phase 3.1 Patient-centred FHIR server

Intent: docs/intents/fhir-health-profile-service.md

| Key | Spec                                                                                                                                                                                                                                                                                                                                                                                                                               | Profile | Depends on | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- | ------ |
| H01 | IPS validation as a module with tests, no server yet: single resources and whole IPS documents checked against the IPS 2.0.1 profiles by our own validator, driven by the profiles ([ADR 0004](docs/adr/0004-validate-fhir-with-our-own-profile-driven-validator.md)). The IPS examples pass; copies with a missing required section, a broken slice or a wrong fixed value fail with an `OperationOutcome`. Its first user is H03 | lean    | —          |        |
| H02 | The headless Bun service: framework (proposed in the plan, the owner chooses), health check, authentication for calling apps, logs without health data, errors as `OperationOutcome`, Docker Compose and CI                                                                                                                                                                                                                        | lean    | —          |        |
| H03 | FHIR resource API for patient-centred resources: create, read, update and search by patient; patients identified by the caller's `system\|value` identifier; every write validated; a patient deleted with everything about them                                                                                                                                                                                                   | lean    | H01, H02   |        |
| H04 | Import an IPS: validate the document, keep it as received, and split it into resources that link back to it, in one transaction                                                                                                                                                                                                                                                                                                    | lean    | H03        |        |
| H05 | Generate an IPS: `Patient/$summary` builds a document from the patient's current resources, valid against the IPS profiles                                                                                                                                                                                                                                                                                                         | lean    | H03        |        |

H01 goes first: it decides whether we write our own validator. H01 and H02 don't depend on each other, nor do H04 and H05. Within 2 days, H01–H03 are the core.

## Change log

- 2026-12-17: roadmap created from `docs/intents/preventive-checkups.md`. All stubs are `lean` although they touch product rules and health data: the user's call, because of the half-day timebox and test-only data.
- 2026-12-17: P02 becomes a health profile service that doesn't depend on Telegram. Same scope; use by other apps and FHIR are listed under "Later" in the intent.
- 2026-12-18: P05 added, a follow-up to P04: reminders before the date, so that an appointment can be booked for the day it's covered again. `lean`, like the rest of the phase.
- 2026-12-18: M2 Virus trends added from `docs/intents/virus-trends.md`. V01 covers COVID-19, flu and RSV in one stub: the RKI publishes them in the same data, so each extra virus costs a line, not an integration. V01 and V02 are `lean`: the intent fixes the wording rules (no medical advice).
- 2026-12-19: M3 FHIR health profile added from `docs/intents/fhir-health-profile-service.md` (an Epic: about 10 tasks in 3 areas). All stubs `lean`, like M1: test data only, and hardening for real patient data gets its own intent. H01 first, because it decides whether we write our own validator.
- 2026-12-20: M3 re-planned as a patient-centred FHIR server rather than a store of IPS documents (the user's call): H03 becomes the resource API, H04 (import an IPS) and H05 (generate an IPS) added, phase renamed. All still `lean`. About 20 tasks, past the 1–2 day wish; H01–H03 are the core.
- 2026-12-20: H01 uses our own validator (ADR 0004), because Medplum's failed the IPS examples. Its estimate grows from about a day to 2–3 days, so the phase is closer to 5 days than the 1–2 day wish: the user's call.
