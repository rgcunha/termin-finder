# FHIR-native health profile service

- **Status:** Accepted
- **Owner:** Ruben Cunha
- **Timebox:** 1–2 days (a wish, not a deadline: the sooner the better)
- **Profile:**
- **Changes:** H01 (docs/specs/006-ips-validation), H02, H03, H04, H05
- **Size:** Epic: ROADMAP.md phase 3.1 Patient-centred FHIR server

## Problem

The health profile service ([ADR 0002](../adr/0002-kotlin-health-profile-service.md)) stores a user's age group and check-up dates in its own model, shaped around Termin Finder's use cases. Only Termin Finder understands that model. No other app can read it or write to it without a custom integration. ADR 0002 left FHIR out on purpose ("No FHIR yet: the model only avoids getting in its way"), and [preventive-checkups.md](preventive-checkups.md) lists "health profiles in a FHIR-compatible format" under "Later".

The service is also the only Kotlin code in a TypeScript and Bun repository, with its own build, toolchain and Java runtime.

The longer-term aim: people create their own health record as IPS FHIR resources, in a client app the owner will build later. They decide whether the bundle stays on their device or is uploaded to a health profile service like this one. Once their data is in the service, several consumer-facing apps, Termin Finder among them, can build use cases on it.

## Proposed outcome

A patient-centred FHIR server, a new version of the health profile service, for consumer-facing apps:

- It stores FHIR R4 resources natively: the resources are what it stores and serves, not a mapping on top of another model.
- It holds the patient and their health information: the resources the International Patient Summary (IPS) covers, and what they refer to. Clinical workflow, billing and administration stay out: consumer apps have no use for them.
- Data comes in two ways: resources created directly through the FHIR API, or an IPS document imported and split into its resources.
- Data goes out the same two ways: resources read and searched through the FHIR API, or an IPS generated for a patient (`$summary`).
- It doesn't depend on any one use case, Termin Finder included. Check-ups and reminders are part of it only where a FHIR resource in scope fits them. If none does, they stay out.

Decided on 2026-12-20:

- Each imported IPS document is also kept exactly as received, never changed. It's the audit trail: every resource it brought in can be traced back to it, with its source and the moment it was stated.
- The calling app says which patient data belongs to, with an identifier it chooses (`system|value`, one system per app); the service keeps its own patient ID behind it. The service doesn't match people across apps or documents by name or birth date.
- A second import doesn't merge with the first: deciding whether two allergies are the same (reconciliation) comes later, in its own intent, as does patient matching.

It is done when an IPS example from the implementation guide can be imported, its resources read and searched, a resource created directly, an IPS generated for the patient, and the patient deleted with everything about them.

The steps after this one, each in its own intent:

1. Connect Termin Finder to the new service.
2. Plan how to retire the Kotlin service.
3. Receive a patient's data through a SMART Health Link.
4. A client app where people create their own IPS, and keep it on their device or upload it.

## Affected users and systems

- The new service, in this repository, next to `health-profile-service/`, which keeps running unchanged.
- Its direct users are consumer-facing apps, such as Termin Finder later. Behind them are the people whose data it is: later, they decide what is stored and which app may see it.
- Not affected for now: the bot, the Kotlin service, `/checkups` and reminders.

## Constraints

- Headless: an HTTP API only, no user interface.
- Free: no paid licence, plan or service, now or as a condition for later features. Open-source dependencies only.
- Ours to extend: the owner can extend the service as far as needed, without waiting on another project or working around its extension points.
- Stack: TypeScript with a modern toolchain and Bun, like the bot. The server framework and libraries are proposed in the plan, and the owner decides on them.
- Standards: FHIR R4 (4.0.1) and IPS 2.0.1 (STU 2), the latest published IPS, which is built on R4. FHIR R5 is newer, but IPS isn't defined on it.
- Validation: every resource and every imported IPS document is checked against the IPS 2.0.1 profiles before it's stored. One that doesn't conform is rejected with the reasons; an import is never stored in part.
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

No open-source project found does exactly this: a patient-centred FHIR service in TypeScript, built around IPS, holding the person's own data for several consumer apps. The personal health records below are apps for one user; the consumer data platforms are shared backends, but closed, paid and fed by providers. This service sits between them.

### FHIR servers: the technical layer

Comparisons for how storage, search and validation work, not for the product (searched 2026-12-19):

| Project                                                                                              | What it is                                                                                                                        | Relevance                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [HAPI FHIR](https://hapifhir.io/)                                                                    | Java, Apache 2.0. The most widely used open-source FHIR server; implements the IPS `$summary` operation since 6.6                 | Runs HL7's [public IPS test server](https://hl7-ips-server.hl7.org/). The reference to compare against, but it's Java, like the stack this intent moves away from                                                                                                       |
| [Medplum](https://github.com/medplum/medplum)                                                        | TypeScript, Apache 2.0. A full FHIR R4 platform (Postgres and Redis) with profile validation from uploaded `StructureDefinition`s | The closest match in TypeScript. Much bigger than a profile service (auth, bots, UI); its validator in `@medplum/core` could be reused. Its own design notes once listed slicing and fixed values as unsupported in validation, which IPS uses; check the current state |
| [node-fhir-server-core](https://github.com/bluehalo/node-fhir-server-core)                           | JavaScript, MIT. A framework for building FHIR R4 servers                                                                         | Little use; validation is structural only, not profiles                                                                                                                                                                                                                 |
| [IPS reference server](https://international-patient-summary.net/ips-reference-server/)              | Implements `$summary` to generate IPS documents                                                                                   | Shows the expected behaviour, not a base to build on                                                                                                                                                                                                                    |
| [YourPHR](https://github.com/jwilleke/yourphr)                                                       | A self-hosted app for viewing your own records, importing FHIR R4 bundles                                                         | A user-facing app, not a service                                                                                                                                                                                                                                        |
| [HL7 Personal Health Records IG](https://build.fhir.org/ig/HL7/personal-health-record-format-ig/en/) | A guide (still in ballot) to formats for importing and exporting personal health data                                             | Worth reading when designing import and export                                                                                                                                                                                                                          |

### Personal health records and consumer data platforms: the product

Searched 2026-12-20:

| Project                                                        | What it is                                                                           | Like us                                                                                         | Unlike us                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Fasten OnPrem](https://github.com/fastenhealth/fasten-onprem) | Self-hosted personal and family health record; Go and TypeScript, GPL-3.0            | Stores FHIR; data comes in as uploaded FHIR bundles or manual entry, close to "upload your IPS" | An app with its own UI for one household, not a service for many apps; connecting to providers is only in its paid product. Its fork [YourPHR](https://github.com/jwilleke/yourphr) says upstream development has stalled |
| [Mere Medical](https://github.com/cfu288/mere-medical)         | Personal health record, local-first and self-hosted; TypeScript, MIT                 | Data kept with the user, like the "keep it on your device" choice                               | An app, not a service; collects data from US patient portals; its SMART app listing says FHIR DSTU2; pre-release                                                                                                          |
| Flexpa, b.well, 1upHealth                                      | Commercial US APIs that give consumer apps a patient's data with their consent       | The closest role: one backend for many consumer apps, on data the patient allows                | Paid, closed source, US only; data comes from insurers and providers, not from the user                                                                                                                                   |
| [Metriport](https://github.com/metriport/metriport)            | FHIR-native health data API; TypeScript, AGPLv3 according to a third-party directory | TypeScript and FHIR-native                                                                      | For organisations, not consumers: pulls records from US hospital networks                                                                                                                                                 |

Fasten is GPL-3.0 and Metriport reportedly AGPLv3: they're fine to study, but copying their code would bring those licences into the service, against "ours to extend".

### Standards and initiatives

- **European Health Data Space:** in force since March 2025. It gives citizens a right to access their health data and names the patient summary as a priority category. HL7 Europe's draft [EU Health Data API](https://hl7.eu/fhir/health-data-api/en/priority-area-eps.html) serves the European patient summary, aligned with IPS, as a FHIR document and through `$summary`, the operation H05 plans.
- **Germany's ePA:** FHIR-based and, since 2025, created by default for people with public insurance ([gesund.bund.de](https://gesund.bund.de/en/die-elektronische-patientenakte)). No source found confirms an IPS download for users today; if one comes, it's a natural source for the client app.
- **Kill the Clipboard** (US, CMS): patient intake with SMART Health Links and patient summaries, with an open-source TypeScript toolkit for links and cards ([Vinta Software](https://www.vintasoftware.com/blog/kill-the-clipboard-paperless-intake)). Useful for the SMART Health Link intent.

### Validation in TypeScript

Validating against profiles is the weakest part of the TypeScript ecosystem. HL7's reference validator is Java. The npm validators that claim profile support (`@iguhealth/fhir-validation`, `@records-fhir/validator` and a few others) are all 0.x, and none says it supports IPS. The plan has to pick one and prove it with the IPS examples, or run the HL7 validator next to the service.

## Open questions

1. ~~Which validator?~~ Decided in [ADR 0004](../adr/0004-validate-fhir-with-our-own-profile-driven-validator.md): our own, driven by the profiles. Medplum's failed the IPS examples.
2. ~~Terminology?~~ Decided in plan 006: required bindings to value sets the packages can expand are checked; codes from SNOMED CT, LOINC and UCUM aren't checked for existence until a terminology server is added.
3. ~~Build or adopt?~~ Decided in [ADR 0003](../adr/0003-build-the-fhir-health-profile-service-on-bun.md): build on Bun, reusing Medplum's libraries.
