# 0002. Keep health profiles in a Kotlin service with Postgres

- **Status:** Accepted
- **Date:** 2026-12-17
- **Related:** plan `docs/specs/002-health-profile-service`, intent `docs/intents/preventive-checkups.md`

## Context

The bot is about to store users' age groups and check-up dates for years. Today it stores only short-lived data, in Redis. The accepted intent asks for a Kotlin service with Postgres, partly to demonstrate more technologies. The owner would like the service to grow into a health profile that other consumers can use, to be compatible with FHIR one day, and to stay simple enough to explain. The timebox is half a day for four changes.

## Decision

A separate service in `health-profile-service/`, in this repository, owns the profiles and the coverage rules.

- **Simple:** Spring Boot with a controller, a service and a Spring Data JDBC repository, and Flyway for migrations.
- **Independent of its consumer:** it's reached only over HTTP, user IDs are plain text chosen by the consumer, and nothing in it mentions Telegram or Doctolib. Stored facts (`/profiles/{userId}`) are separate from the German insurance rules (`/profiles/{userId}/coverage`).
- **No FHIR yet:** the model only avoids getting in its way.

## Options considered

| Option                           | Pros                                                                                        | Cons                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Kotlin with Spring Boot (chosen) | Well documented; the owner knows its structure; database, migrations and tests fit together | Heavy for four routes                                      |
| Kotlin with Ktor                 | Smaller, starts faster                                                                      | More parts to choose and connect by hand                   |
| A FHIR server, such as HAPI FHIR | Standard API from the start                                                                 | Much to learn and explain; far more than a few fields need |
| Postgres from the existing bot   | One process, one language                                                                   | Doesn't meet the intent; no reuse by other consumers       |

## Consequences

- The repository has two languages and two builds. CI takes longer, and running everything locally needs Docker.
- The bot has to handle the service being down.
- The check-up IDs exist in both TypeScript and Kotlin, and must be changed together.

### A later step to FHIR

A read-only export could come first, built from the stored facts:

| Stored        | FHIR R4                                  | Note                                                                                  |
| ------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- |
| User ID       | `Patient.identifier`                     | With a naming system per consumer                                                     |
| Last check-up | `Procedure`, status `completed`          | Needs a standard code for each check-up                                               |
| `2025`        | `performedDateTime: "2025"`              | FHIR dates can be a year only                                                         |
| `2026-H2`     | `performedPeriod`, 1 July to 31 December | FHIR has no half-years                                                                |
| Age group     | No direct match                          | `Patient.birthDate` would be more than we need to store, so probably an `Observation` |

Coverage stays outside FHIR: it's worked out, not stored.
