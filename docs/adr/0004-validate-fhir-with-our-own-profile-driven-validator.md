# 0004. Validate FHIR with our own validator, driven by the profiles

- **Status:** Accepted
- **Date:** 2026-12-20
- **Related:** supersedes [ADR 0003](0003-build-the-fhir-health-profile-service-on-bun.md); intent `docs/intents/fhir-health-profile-service.md`; plan `docs/specs/006-ips-validation`

## Context

ADR 0003 chose to build the FHIR health profile service on Bun, reusing two Medplum libraries: `@medplum/fhirtypes` for the types and the validator in `@medplum/core` for the IPS profiles. It said that if the validator failed the IPS examples, we'd write our own.

A spike on 2026-12-20, with the IPS 2.0.1 package and `@medplum/core` 5.3.1:

- it can't load the IPS `Bundle` and `DiagnosticReport` profiles ("unsupported slicing discriminator type: profile"; 17 slices in IPS use it);
- it reports a valid `Composition`'s required sections as missing;
- it rejects version-qualified reference targets (`…/Practitioner|4.0.1`);
- it accepts codes outside required value sets.

The same day, `@records-fhir/validator` 0.16.0 (TypeScript, Apache 2.0) did much better. It gets slicing, fixed values, required codes and FHIRPath right. But it doesn't apply the IPS profiles to bundle entries, so it misses a document without its allergies section. It doesn't check reference target types, and it fails two valid examples on a code system the packages lack. It's also version 0.x, the open-source part of a commercial product, with a heavy dependency tree.

The owner wants the service free and fully theirs to extend, and validation is its core: every write goes through it.

## Decision

Write our own validator, driven by the HL7 packages' `StructureDefinition` snapshots rather than hand-written rules. It checks:

- cardinality, types and primitives;
- fixed and pattern values;
- required bindings;
- slicing by value, pattern, type and profile;
- references;
- FHIRPath invariants, with HL7's `fhirpath` library.

The service is still built on Bun, as ADR 0003 decided. `@medplum/fhirtypes` stays for the TypeScript types, and `@medplum/core` isn't used. The FHIR packages come from packages.fhir.org, pinned by checksum.

## Options considered

| Option                                                 | Pros                                                                                                                                  | Cons                                                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Our own validator, driven by the profiles (chosen)     | Fully ours; one validator for documents and resources; follows the profiles when IPS changes; no runtime dependency beyond `fhirpath` | 2–3 days to build; we maintain it; correctness rests on our tests, the IPS examples and broken copies |
| `@records-fhir/validator`, with our own document layer | About a day; most rules already right                                                                                                 | 0.x; direction set by a commercial product; heavy dependencies; two layers to keep consistent         |
| Medplum's validator (ADR 0003)                         | Already chosen; light                                                                                                                 | Fails on the IPS document and its sections                                                            |
| Hand-written IPS rules                                 | Quick                                                                                                                                 | Drifts from the profiles; covers IPS only                                                             |
| HL7's Java validator                                   | The reference implementation                                                                                                          | Java, which the service is meant to leave behind                                                      |

## Consequences

- H01 grows from about a day to 2–3 days; ROADMAP.md records the overrun.
- We own a validator: each new profile or FHIR feature we accept may need work in it. Rules it can't decide yet report a warning, never a false error.
- Codes from SNOMED CT, LOINC and UCUM aren't checked for existence until a terminology server is added.
- `@records-fhir/validator` remains the fallback if maintaining our own costs too much. Its spike results are in plan 006.
