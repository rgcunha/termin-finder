# FHIR-native health profile service

- **Status:** Accepted
- **Owner:** Ruben Cunha
- **Timebox:** 1–2 days (a wish, not a deadline: the sooner the better)
- **Profile:**
- **Changes:** H01, H02, H03
- **Size:** Epic: ROADMAP.md phase 3.1 IPS store

## Problem

The health profile service ([ADR 0002](../adr/0002-kotlin-health-profile-service.md)) stores a user's age group and check-up dates in its own model, shaped around Termin Finder's use cases. Only Termin Finder understands that model. No other app can read it or write to it without a custom integration. ADR 0002 left FHIR out on purpose ("No FHIR yet: the model only avoids getting in its way"), and [preventive-checkups.md](preventive-checkups.md) lists "health profiles in a FHIR-compatible format" under "Later".

The service is also the only Kotlin code in a TypeScript and Bun repository, with its own build, toolchain and Java runtime.

## Proposed outcome

A new version of the health profile service that:

- supports FHIR resources only, natively: the resources are what it stores and serves, not a mapping on top of another model,
- captures the whole International Patient Summary (IPS) as FHIR data, so that many future use cases can be built on it,
- doesn't depend on any one use case, Termin Finder included. Check-ups and reminders are part of it only where an IPS resource fits them. If none does, they stay out.

Decided on 2026-12-20, for auditability:

- Each IPS document is kept exactly as received, never changed or merged with another. That way every fact keeps its source and the moment it was stated.
- The latest document for a patient is their current profile; the earlier ones are its history.
- The calling app says which patient a document belongs to, using an ID it chooses, as with the Kotlin service. The service doesn't match people across documents by name or birth date.
- Merging documents into one current set of resources (reconciliation) and matching patients come later, each in its own intent, when a use case needs them.

It is done when an IPS document, such as the examples published with the IPS implementation guide, can be stored and read back as the same FHIR resources.

The steps after this one, each in its own intent:

1. Connect Termin Finder to the new service.
2. Plan how to retire the Kotlin service.
3. Create a patient profile from a SMART Health Link.

## Affected users and systems

- The new service, in this repository, next to `health-profile-service/`, which keeps running unchanged.
- Its users are other apps, not people directly. Termin Finder becomes one of them later.
- Not affected for now: the bot, the Kotlin service, `/checkups` and reminders.

## Constraints

- Headless: an HTTP API only, no user interface.
- Free: no paid licence, plan or service, now or as a condition for later features. Open-source dependencies only.
- Ours to extend: the owner can extend the service as far as needed, without waiting on another project or working around its extension points.
- Stack: TypeScript with a modern toolchain and Bun, like the bot. The server framework and libraries are proposed in the plan, and the owner decides on them.
- Standards: FHIR R4 (4.0.1) and IPS 2.0.1 (STU 2), the latest published IPS, which is built on R4. FHIR R5 is newer, but IPS isn't defined on it.
- Validation: every IPS document is checked against the IPS 2.0.1 profiles before it's stored. One that doesn't conform is rejected with the reasons, not stored in part.
- Data: test data only for now. The design must not rule out real patient data later (see "Hardening for real patient data").
- Health data, wherever it comes from: the service never writes patient identifiers or clinical data to its logs or error messages (as `AGENTS.md` requires of the current service).
- Only apps that are allowed in can read or write data. The Kotlin service already authenticates its callers; the new one shouldn't be weaker. Which app may see which patient is decided by a later use case.
- Deleting a patient deletes everything stored about them, so that `/stop` can still keep its promise once the bot is connected.

### Hardening for real patient data

Out of scope for this intent: building it would take well past 1–2 days, so it gets its own intent once the service works. This intent only has to leave room for it. The plan says, for each item, why the design doesn't block it:

- Health data is special-category data under GDPR (Art. 9): a legal basis and explicit consent per patient, a data protection impact assessment, hosting in the EU.
- Encryption in transit and at rest, with keys kept apart from the data.
- Each calling app identified on its own, with access limited to what it needs, for example by a standard such as SMART Backend Services.
- A record of who read or changed what, for example as FHIR `AuditEvent`s, and consent as FHIR `Consent`.
- Erasure that also reaches backups, and a retention period.
- Data minimisation: no field stored that no use case needs.

## Research: existing projects

No open-source project found does exactly this: a small TypeScript service that stores whole IPS documents natively and is independent of its use cases. The nearest (searched 2026-12-19):

| Project                                                                                              | What it is                                                                                                                        | Relevance                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [HAPI FHIR](https://hapifhir.io/)                                                                    | Java, Apache 2.0. The most widely used open-source FHIR server; implements the IPS `$summary` operation since 6.6                 | Runs HL7's [public IPS test server](https://hl7-ips-server.hl7.org/). The reference to compare against, but it's Java, like the stack this intent moves away from                                                                                                       |
| [Medplum](https://github.com/medplum/medplum)                                                        | TypeScript, Apache 2.0. A full FHIR R4 platform (Postgres and Redis) with profile validation from uploaded `StructureDefinition`s | The closest match in TypeScript. Much bigger than a profile service (auth, bots, UI); its validator in `@medplum/core` could be reused. Its own design notes once listed slicing and fixed values as unsupported in validation, which IPS uses; check the current state |
| [node-fhir-server-core](https://github.com/bluehalo/node-fhir-server-core)                           | JavaScript, MIT. A framework for building FHIR R4 servers                                                                         | Little use; validation is structural only, not profiles                                                                                                                                                                                                                 |
| [IPS reference server](https://international-patient-summary.net/ips-reference-server/)              | Implements `$summary` to generate IPS documents                                                                                   | Shows the expected behaviour, not a base to build on                                                                                                                                                                                                                    |
| [YourPHR](https://github.com/jwilleke/yourphr)                                                       | A self-hosted app for viewing your own records, importing FHIR R4 bundles                                                         | A user-facing app, not a service                                                                                                                                                                                                                                        |
| [HL7 Personal Health Records IG](https://build.fhir.org/ig/HL7/personal-health-record-format-ig/en/) | A guide (still in ballot) to formats for importing and exporting personal health data                                             | Worth reading when designing import and export                                                                                                                                                                                                                          |

Validating against profiles is the weakest part of the TypeScript ecosystem. HL7's reference validator is Java. The npm validators that claim profile support (`@iguhealth/fhir-validation`, `@records-fhir/validator` and a few others) are all 0.x, and none says it supports IPS. The plan has to pick one and prove it with the IPS examples, or run the HL7 validator next to the service.

## Open questions

1. ~~Which validator?~~ Decided in [ADR 0003](../adr/0003-build-the-fhir-health-profile-service-on-bun.md): Medplum's, and our own if it fails the IPS examples.
2. Terminology: IPS binds codes to SNOMED CT, LOINC and others. Does validation check that codes exist (which needs a terminology server), or only their structure at first?
3. ~~Build or adopt?~~ Decided in [ADR 0003](../adr/0003-build-the-fhir-health-profile-service-on-bun.md): build on Bun, reusing Medplum's libraries.
