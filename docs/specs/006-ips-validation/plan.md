# 006 – IPS validation: Plan

- **Status:** Approved
- **Intent:** docs/intents/fhir-health-profile-service.md
- **Roadmap:** H01
- **Timebox:** 2–3 days. The intent wishes 1–2 days for the whole phase; our own validator ([ADR 0004](../../adr/0004-validate-fhir-with-our-own-profile-driven-validator.md)) takes this stub alone past that, and ROADMAP.md records it

## Acceptance criteria

"The packages" are the FHIR packages pinned in `fhir-packages.json`: `hl7.fhir.uv.ips` 2.0.1 and the four it declares as dependencies: `hl7.fhir.r4.core` 4.0.1, `hl7.terminology.r4` 7.2.0, `hl7.fhir.uv.extensions.r4` 5.3.0 and `hl7.fhir.uv.ipa` 1.1.0. "An error" is an `OperationOutcome` issue with severity `error`. A resource or document is valid when its outcome has no errors.

- AC-1: WHEN each example `Bundle` in the IPS package is validated as a document THE validator SHALL find no errors.
- AC-2: WHEN each other example in the IPS package is validated against the profile the IPS `ImplementationGuide` gives it (`exampleCanonical`) THE validator SHALL find no errors.
- AC-3: WHEN a copy of `Bundle-bundle-minimal` is validated as a document THE validator SHALL report exactly one error more than for the original, with the issue code and location given here, for each of these changes:

  | Change                                                             | Rule broken                                                                                     | Code        | Location                                       |
  | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------- |
  | the allergies section (LOINC `48765-2`) removed                    | slice `sectionAllergies` is 1..1 in the IPS `Composition`                                       | `structure` | `Bundle.entry[0].resource.section`             |
  | the allergies section's entry pointing to the bundle's `Condition` | `section:sectionAllergies.entry` may only reference `AllergyIntolerance` or `DocumentReference` | `structure` | `Bundle.entry[0].resource.section[2].entry[0]` |
  | `Bundle.type` set to `collection`                                  | fixed value `document`                                                                          | `value`     | `Bundle.type`                                  |
  | the `Composition` entry removed                                    | slice `composition` of `Bundle.entry` is 1..1                                                   | `structure` | `Bundle.entry`                                 |
  | a section entry pointing to a `fullUrl` that isn't in the bundle   | a document's references resolve inside it (FHIR documents rule)                                 | `not-found` | that entry's `reference`                       |

  The section index in the table is the one in `Bundle-bundle-minimal`. Removing the `Composition` may also break rules that depend on it, so that case asserts the listed issue is present, not the count.
- AC-4: WHEN a single resource is validated against its IPS profile THE validator SHALL report one error, with the given code and location, for:
  - a missing required element: a `Patient` without `birthDate` (`required`, `Patient.birthDate`);
  - a value of the wrong type, `Patient.birthDate: 42`, or a malformed primitive, `"1970-13-45"` (`value`, `Patient.birthDate`);
  - an element the profile doesn't define: `Patient.favouriteColour` (`structure`, `Patient.favouriteColour`);
  - a code outside a required value set the packages can expand: `Immunization.status: "nonsense"` (`code-invalid`, `Immunization.status`);
  - a violated FHIRPath invariant with severity `error`: an `Observation` with both `valueQuantity` and `dataAbsentReason`, rule `obs-6` (`invariant`, `Observation`).
- AC-5: Every issue SHALL have a severity, an issue code, the FHIRPath location of the problem in `expression`, and a text naming the rule: the element, slice, value set or invariant key. No text SHALL quote a value from the resource or an exception message, so that an outcome can be logged without health data.
- AC-6: WHEN the validator can't decide a rule from the packages THE validator SHALL report a `warning` ("not checked: …"), not an error, and the IPS examples SHALL stay valid. That covers:
  - value sets that need a system the packages don't contain (SNOMED CT, LOINC, UCUM, ICD-O-3), that use `filter`, or whose code system has `content` `not-present` or `fragment`;
  - FHIRPath functions the library can't evaluate (`conformsTo`, `memberOf`, `htmlChecks`, `resolve` outside a bundle);
  - FHIRPath expressions that fail to evaluate.
- AC-7: The package fetch SHALL download each package missing from `.fhir-packages/` from packages.fhir.org, check it against its SHA-256 in `fhir-packages.json`, and fail on a mismatch, without unpacking anything. It SHALL refuse archive members with absolute paths or `..`, and fail if the IPS package's declared dependencies differ from `fhir-packages.json`. Validation and its tests SHALL read the packages from disk only, and SHALL fail with "run fetch-packages" when they're missing.
- AC-8: WHEN a profile URL is unknown THE validator SHALL report an error (`not-found`), not throw.
- AC-9: WHEN the input isn't a FHIR resource (`null`, an array, a string, no or an unknown `resourceType`), or contains keys such as `__proto__`, or is nested more than 64 levels deep THE validator SHALL return an `OperationOutcome` with an error and never throw.

## Approach

ADR 0004 replaces ADR 0003's validator choice with our own. Medplum's validator can't load the IPS `Bundle` profile and misreads its sections. `@records-fhir/validator` misses documents without required sections.

It's a **general validator driven by the profiles**, not hand-written IPS rules. It reads each profile's snapshot from the HL7 packages and walks the resource against it, element by element:

- cardinality, types and primitive formats, unknown elements;
- fixed and pattern values;
- required bindings to value sets the packages can expand;
- slicing by value, pattern, type and profile: the three kinds IPS uses, in 55, 18 and 17 slices;
- reference targets, resolved inside a bundle by `fullUrl`;
- FHIRPath invariants, through the `fhirpath` library.

**The one hand-written rule:** a document's references must resolve inside the bundle. It comes from FHIR's rules for documents, not from a `StructureDefinition`.

The module lives in the new service's own folder, `fhir-health-profile-service/`. It's a separate Bun package with its own `package.json` and `bun.lock`, like `health-profile-service/`, so it doesn't touch the bot's Docker image and can move to its own repository later. There's no server yet: that's H02. Its first user is H03, which decides which profile applies to each stored resource.

## Technical design

### Package layout

```
fhir-health-profile-service/
  package.json            fhirpath; devDependencies: @medplum/fhirtypes, @types/bun, typescript
  bun.lock
  tsconfig.json
  fhir-packages.json      name, version, sha256 of each FHIR package
  scripts/fetch-fhir-packages.ts
  scripts/ips-report.ts   errors per rule over all IPS examples (development aid, not a test)
  .fhir-packages/         git-ignored: <name>#<version>/package/…
  src/validation/
    index.ts              createFhirValidator(): FhirValidator
    definitions.ts        canonical URL → StructureDefinition | ValueSet | CodeSystem
    elements.ts           walk a value against a snapshot
    json.ts               FHIR JSON rules: arrays, _element companions, empty values, depth
    primitives.ts         formats of date, dateTime, instant, id, uri, code, decimal…
    values.ts             fixed[x] and pattern[x]
    terminology.ts        expand a value set; is a code in it
    slicing.ts            match values to slices by discriminator; slice rules
    references.ts         target types; resolve within a Bundle; document rule
    invariants.ts         FHIRPath constraints, compiled once
    outcome.ts            issue builders
    __tests__/
```

Repository changes outside the folder:

- **`.harness.json`:**
  - `install` also runs `bun install --frozen-lockfile` in the folder, then `fetch-packages`;
  - `typecheck` also runs `tsc` with the folder's `tsconfig.json`.
- **Tests:** the root `bun run test` finds the folder's tests, and Bun resolves their imports from the folder's `node_modules`.
- **`.dockerignore`** leaves the folder out of the bot's image.
- **`ci.yml`** caches `.fhir-packages/`, keyed on `fhir-packages.json`.

### Contract

```ts
export type FhirValidator = {
  validateResource(resource: unknown, profileUrl?: string): Promise<OperationOutcome>;
  validateDocument(bundle: unknown): Promise<OperationOutcome>; // against the IPS Bundle profile
};

type FhirValidatorDeps = { definitions?: Definitions }; // default: the packages on disk

export const fhirValidator: FhirValidator;
export default createFhirValidator;
```

- **Async**, so that loading definitions from disk never blocks a request in H03.
- **Profile:** without one, `validateResource` uses the first `meta.profile` it knows, or else the base R4 definition of the type.
- **Test doubles:** `Definitions` (`getByUrl(url): Promise<…>`) lets unit tests pass small hand-written profiles instead of the packages.
- **Input as `unknown`:** callers hand over untrusted JSON (AC-9).

### How a value is checked

```mermaid
flowchart TD
  R[resource + profile URL] --> J{json: a resource? depth ≤ 64?}
  J -->|no| E[error, no throw]
  J -->|yes| D[definitions: profile snapshot]
  D --> W[elements: walk each element definition]
  W --> C[cardinality, type, primitive format, unknown elements]
  W --> V[fixed / pattern values]
  W --> T[required binding → terminology]
  W --> S[slicing: match values to slices, then check each slice]
  S -->|profile discriminator| R2[validate the value against the slice's profile]
  W --> X[complex type or contentReference → that definition]
  W --> REF[reference: target type, resolved by fullUrl in a Bundle]
  W --> I[invariants: FHIRPath on the element]
  C & V & T & S & REF & I --> O[OperationOutcome issues]
```

- **Recursion:** a complex element whose children aren't in the snapshot is checked against its type's base definition. A `contentReference` (`#Composition.section`) points back into the same snapshot. A `Bundle.entry.resource` or contained resource is checked against the profile its slice requires, its `meta.profile`, or its type's base definition.
- **FHIR JSON:**
  - an element with max `*` must be an array, others a single value;
  - `_birthDate`-style companions carry a primitive's id and extensions, and aren't unknown elements;
  - `null`, `""`, `{}` and `[]` are invalid values.
- **Definitions:**
  - Every package's `.index.json` maps canonical URLs to files. A file is read only when first needed and then cached, so startup doesn't parse the 13 MB core package.
  - When one URL is defined in more than one package, `url|version` picks the exact version. Otherwise the order is IPS, extensions, IPA, terminology, core.
- **Value sets:**
  - Expanded once and cached from `compose.include`: whole code systems including nested concepts, listed concepts, `valueSet` imports and `exclude`.
  - Anything else is a warning (AC-6).
  - Only `required` bindings are errors; weaker bindings aren't checked.
- **Invariants:**
  - Each FHIRPath expression is compiled once with the R4 model and cached; `ele-1` and `ext-1` run on every element.
  - `error` severity becomes an error, `warning` a warning.
  - A failed evaluation is a warning naming only the key, never the exception message.
- **Hostile input:** keys are read with `Object.keys` and `Object.hasOwn`, and nothing from the input is assigned onto our own objects, so `__proto__` is just an unknown element.

### Packages

- **Downloading:** `scripts/fetch-fhir-packages.ts` reads `fhir-packages.json`. For each package missing from `.fhir-packages/<name>#<version>/`, it downloads `https://packages.fhir.org/<name>/<version>`.
- **Checking:** it checks the SHA-256, lists the archive with `tar -tzf` to refuse absolute paths and `..`, then unpacks it with `tar -xzf`. Finally it checks the IPS package's `dependencies` against the file.
- **Size:** about 20 MB in all, downloaded once per machine and kept in CI's cache.
- **Checksums:** first recorded in T1 from downloads made on 2026-12-20 (IPS 2.0.1: `7183242b70fb2a90…`). The PR is where they're reviewed.
- **Why not npm:** FHIR packages aren't on npmjs. The names there belong to unrelated copies, and `hl7.fhir.r4.core` there is an npm security placeholder.

## Alternatives rejected

- **Medplum's validator** (ADR 0003): fails on the IPS document and sections (ADR 0004).
- **`@records-fhir/validator` with our own document layer:** about a day, and most rules right. But it's 0.x, steered by a commercial product, with a heavy dependency tree; the user chose our own (ADR 0004). It's the fallback if maintaining ours costs too much.
- **Hand-written IPS rules:** drift from the profiles. **Fixing Medplum upstream:** their codebase and pace. **HL7's Java validator,** even offline to produce reference results: Java, which the service leaves behind. The IPS examples and the broken copies are the evidence instead.
- **A Bun workspace in the root package:** the bot's Dockerfile installs from the root `package.json` and `bun.lock`, and would break or bundle the validator's dependencies. A separate package also fits a later move to its own repository.
- **Committing the package JSON:** about 20 MB of generated files in every clone. **Installing from npmjs:** not published there by HL7.

## Risks

- **Riskiest: slicing by profile.** It validates each bundle entry against every candidate slice's profile. T4 starts with it on one bundle entry. A rule we can't finish in time becomes a warning ("not checked"), recorded in Decisions, never a false error.
- **False errors on valid examples:** `scripts/ips-report.ts` lists errors per rule over every example from T1 on, so the gap shows from the first commit. T7 makes the suite strict. Each failure is our bug or a rule to turn into a warning, never a skipped example.
- **Performance:** `ele-1` and `ext-1` run on every element. T7 measures `Bundle-bundle-ips-all-sections`. The test fails above 3 s, the goal is under 1 s, and the measured time is recorded here. `@records-fhir/validator` took 2.2 s on it.
- **Larger tasks:** T2 and T4 may exceed 300 lines. Each may land as two commits, each green on its own.
- **packages.fhir.org down:** a fresh install fails until it's back. CI's cache and local copies are unaffected.
- **`bun.lock` files are protected paths:** they change only through `bun add` and `bun install`.
- **`fhirpath` licence:** BSD-style, by the U.S. National Library of Medicine's Lister Hill Center and Health Samurai. Its licence file must stay with it (checked 2026-12-20).

## Changed files

- `fhir-health-profile-service/**`
- `.harness.json`
- `.gitignore`
- `.dockerignore`
- `.github/workflows/ci.yml`
- `README.md`
- `docs/specs/006-ips-validation/plan.md`

## Tasks

- [ ] **T1 – Skeleton and packages**:
  - the package: `package.json`, `tsconfig.json`, `fhir-packages.json` with checksums;
  - the fetch script;
  - `.harness.json`, `.gitignore`, `.dockerignore` and the CI cache;
  - `definitions.ts`;
  - `validateResource` checking cardinality only, and rejecting non-resources;
  - `scripts/ips-report.ts`.

  · covers: AC-7, AC-8 · test:
  - `__tests__/fetch-fhir-packages.test.ts`: checksum mismatch, `..` member and dependency mismatch fail, with local archives;
  - `__tests__/definitions.test.ts`: IPS `Patient` profile found; precedence; unknown URL;
  - `__tests__/validator.test.ts`: IPS `Patient` example valid; without `birthDate` → `required` at `Patient.birthDate`; unknown profile → `not-found`
- [ ] **T2 – Elements and JSON**:
  - choice types;
  - complex types through their base definitions;
  - `contentReference`;
  - primitive formats;
  - FHIR JSON rules;
  - unknown elements;
  - depth limit and hostile input.

  · covers: AC-4 (type, primitive, unknown element), AC-5, AC-9 · test: `__tests__/elements.test.ts`, `__tests__/json.test.ts`, `__tests__/primitives.test.ts`, with small hand-written profiles
- [ ] **T3 – Values and terminology**: fixed and pattern values; value set expansion (concepts, imports, exclude); required bindings for `code`, `Coding` and `CodeableConcept`; warnings for what can't be expanded. · covers: AC-4 (code), AC-6 (value sets) · test: `__tests__/values.test.ts`, `__tests__/terminology.test.ts` (`Immunization.status` "nonsense" → `code-invalid`; a SNOMED-bound code → warning only)
- [ ] **T4 – Slicing**: profile discriminator first, on one bundle entry; then value, pattern and type discriminators, slice cardinality, open and closed rules, ordered slices; the `Composition` sections. · covers: AC-3 (missing section) · test: `__tests__/slicing.test.ts`: hand-written profiles, then the IPS `Composition` with and without its allergies section
- [ ] **T5 – Documents and references**: `validateDocument`; `resolve()` by `fullUrl`; target types, version-qualified ones included; the document rule for unresolved references. · covers: AC-1, AC-3 (entry type, `Bundle.type`, `Composition` entry, unknown `fullUrl`) · test: `__tests__/document.test.ts`
- [ ] **T6 – Invariants**: FHIRPath constraints, compiled once with the R4 model; functions it can't evaluate and failed evaluations → warnings without the message. · covers: AC-4 (invariant), AC-6 (FHIRPath) · test: `__tests__/invariants.test.ts` (`obs-6`; an expression using `conformsTo` → warning)
- [ ] **T7 – All IPS examples**: every example bundle and resource valid; the broken copies of AC-3 and AC-4 in one table-driven suite, each asserting code, location and one extra error; no issue text contains a value from its resource; timing of the largest example. · covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6 · test: `__tests__/ips-examples.test.ts`
- [ ] **T8 – Docs**: README (project structure, fetching the packages); the measured timing and any "not checked" rules under Decisions; plan status → Done. · covers: — · test: none (docs)

## Decisions

- 2026-12-20: our own validator, driven by the profiles (ADR 0004, the user's choice over `@records-fhir/validator`). `@medplum/core` isn't used. `@medplum/fhirtypes` stays, as a dev dependency, for the types.
- Terminology (the intent's open question 2): only required bindings to value sets the packages can expand are checked. SNOMED CT, LOINC and UCUM codes aren't checked for existence until a terminology server is added.
- The folder is `fhir-health-profile-service/`, a separate Bun package next to `health-profile-service/`.
- Which profile applies to a stored resource is H03's decision. The validator takes whatever profile it's given.

## Cut

- Checking extensions against their own definitions: H01 checks an extension's shape (a `url`, and a value or nested extensions, through `ext-1`), not its content. That's a candidate for a later stub. Unknown extensions raise no issue.
