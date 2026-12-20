# 0003. Build the FHIR health profile service on Bun, reusing Medplum's libraries

- **Status:** Superseded by [0004](0004-validate-fhir-with-our-own-profile-driven-validator.md)
- **Date:** 2026-12-19
- **Related:** intent `docs/intents/fhir-health-profile-service.md`, [ADR 0002](0002-kotlin-health-profile-service.md)

## Context

The intent asks for a new, headless health profile service, next to the Kotlin one from ADR 0002, a patient-centred FHIR R4 server for consumer-facing apps that stores resources natively, imports and generates International Patient Summaries (IPS 2.0.1), rejects data that doesn't conform to the IPS profiles, and doesn't depend on any use case. It must be TypeScript on Bun, like the bot, and stay small enough to explain. It holds test data only for now, but must not rule out real patient data later: per-app access, audit, consent, encryption, erasure. Nothing may cost money, and the owner must be able to extend the service as far as needed. The wish is 1–2 days.

There is no open-source TypeScript service that does just this (see the intent's research). The hard parts are the same whichever way it's built: validating against the IPS profiles, FHIR search, and the hardening needed for real data. HL7's reference validator and HAPI FHIR do validation best, but they're Java, and leaving the JVM is one of the reasons for the new service; HAPI is therefore out. Medplum (Apache 2.0, TypeScript, `@medplum/core` 5.3.1) is the closest match: a full FHIR R4 platform with profile validation, OAuth 2, SMART and access policies. Its server needs Node.js 22+, Postgres and Redis; running it on Bun isn't documented. Self-hosting is free, with no licence keys; its paid plans add hosting, support and managed terminology. It keeps its own entities (`Project`, `User`, `ProjectMembership`, `AccessPolicy`) as resources next to the FHIR ones, and is extended through its own mechanisms (Bots, custom operations) or by forking it. Its validator once listed slicing and fixed values as unsupported, and IPS profiles use both; whether that's fixed isn't documented.

## Decision

Build our own service on Bun, and reuse Medplum's libraries without running its server: `@medplum/fhirtypes` for the FHIR R4 types and the validator in `@medplum/core` for the IPS profiles.

The first task of the plan proves the validator: the IPS 2.0.1 examples must pass, and copies with a broken slice, a missing required section and a wrong fixed value must fail. If it can't do that, we write our own validator for the IPS profiles before more code is written.

## Options considered

| Option                                                   | Pros                                                                                                                                                           | Cons                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Build it ourselves on Bun, no FHIR libraries          | Smallest and fully ours; nothing to learn from others                                                                                                          | We write the FHIR types and a validator for profiles with slicing: alone, more than the 1–2 days; a home-made validator is hard to trust with health data                                                                                                                                                      |
| B. Build it on Bun, reusing Medplum's libraries (chosen) | Small service we can explain end to end; tested FHIR types and a maintained, Apache 2.0 validator; the libraries are plain TypeScript, so likely to run on Bun | IPS support of the validator is unproven (slicing); search, history, auth and audit are ours to write; we depend on Medplum's release pace                                                                                                                                                                     |
| C. Run the Medplum server, headless                      | Search, history, transactions, validation, OAuth 2, SMART and access policies already there: covers much of the real-data hardening                            | A platform, not a service: Postgres, Redis and a multi-tenant project model to run and learn; Node.js, not Bun; we'd configure it rather than build and explain it; extending it means its extension points or a fork of a large monorepo; stores its own non-FHIR entities; the same unproven slicing support |
| HAPI FHIR (excluded)                                     | The strongest IPS validation and the IPS `$summary` operation                                                                                                  | Java, which the new service is meant to leave behind                                                                                                                                                                                                                                                           |

## Consequences

- The service stays small, and every line is ours to explain, but FHIR search and version history are ours to build, so the plan has to limit them to what the first use cases need.
- The hardening for real patient data (per-app access, audit, consent) is built by us later, in its own intent, not inherited from Medplum.
- Medplum's libraries are Apache 2.0 and free. If one stops fitting, it can be forked or replaced without touching the rest of the service, so they don't limit how far the service can be extended.
- If the validator fails the first task, we write our own validator for the IPS profiles.
- The FHIR types are simple enough to write or generate ourselves, so `@medplum/fhirtypes` can be dropped later without a new decision.
- Terminology (whether SNOMED CT and LOINC codes exist) isn't checked by this choice; it's an open question in the intent.
