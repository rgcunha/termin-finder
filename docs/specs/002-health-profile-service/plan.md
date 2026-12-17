# 002 – Health profile service: Plan

- **Status:** Done
- **Intent:** docs/intents/preventive-checkups.md
- **Roadmap:** P02
- **Timebox:** part of the intent's half day for P01 to P04. P02 gets about an hour, including review, like P01. If T1 isn't green in CI after 20 minutes, the Kotlin linter goes

## Acceptance criteria

"The service" is the new Kotlin service. "Check-up" means `skin`, `checkup` or `dentist`, the IDs in `src/config/preventive-services.ts`. A profile is a user's age group and when they last had each check-up.

- AC-1: WHEN a consumer sends a user's profile THE service SHALL store it in place of any earlier one and return it.
- AC-2: WHEN a consumer asks for a user's profile THE service SHALL return it, or answer 404 when there is none.
- AC-3: WHEN a consumer deletes a user's profile THE service SHALL delete everything stored about them and answer 204, also when nothing was stored.
- AC-4: WHEN a consumer asks for a user's coverage THE service SHALL work it out for all three check-ups from the stored profile, the current rules and today's date in Berlin, or answer 404 when there is no profile.
- AC-5: THE service SHALL report skin cancer screening as covered every 2 calendar years from 35, and as covered from age 35 for the 18–34 group.
- AC-6: THE service SHALL report the general check-up as covered once from 18 to 34, then as covered from age 35; and every 3 calendar years from 35.
- AC-7: THE service SHALL report the dentist check-up as covered once per half calendar year from 18.
- AC-8: WHEN the profile has no date for a check-up that covers the user's age group THE service SHALL report it as covered now.
- AC-9: THE service SHALL return each rule's official source and the date it was last checked.
- AC-10: WHEN a profile is invalid (a missing field, an unknown age group or check-up, a malformed period, a year for the dentist, a half-year for the others, a period in the future) or the user ID is longer than 64 characters THE service SHALL answer 400 and leave the stored profile unchanged.
- AC-11: WHEN a request has no password or a wrong one THE service SHALL answer 401 without touching the data. Only the health check works without it. THE service SHALL refuse to start with a password shorter than 32 characters.
- AC-12: THE service and its database SHALL NOT write user IDs or profile data to the logs, including when a request is invalid or fails.
- AC-13: `docker compose up` SHALL start the service and Postgres along with the bot, keep the profiles between runs, and publish the service on `127.0.0.1` only and Postgres not at all.
- AC-14: CI SHALL check the service with the same command as a local check.

## Approach

A plain Spring Boot CRUD service in `health-profile-service/`, with its own Gradle build: a controller, a service and a repository per the usual Spring layers, wired by constructor injection. It stores only facts. Coverage is worked out from them on every request and never stored, so a changed rule applies to everyone at once. The rules live in one file, the only real logic here.

The service knows nothing about Telegram or Doctolib, so that another consumer could use it later. It returns data, not sentences: the wording ("covered now", "covered from 2027") belongs to the bot. Nothing in `src/` changes, because P03 writes the client along with the first command that needs it.

## Technical design

### Stack

Kotlin 2.4, Spring Boot 4.2 (Web MVC, Security, Validation, Data JDBC, Flyway, Actuator), Java 25, Gradle 9.9 through its wrapper, Postgres 18. Tests use JUnit and Testcontainers. These are the versions start.spring.io generated on 2026-12-17. kotlinter lints and formats. See [ADR 0002](../../adr/0002-kotlin-health-profile-service.md).

### Structure

It follows the owner's earlier Kotlin CRUD project, with the same layers and names. No files are copied from it.

```text
health-profile-service/src/main/kotlin/healthprofile/
  HealthProfileApplication.kt
  AppConfig.kt                 the clock, which tests replace
  WebSecurityConfig.kt         Basic auth, open health check
  domain/api/                  ProfilesController, DTOs, the handler for database errors
  domain/converter/            toDTO() and toEntity()
  domain/model/                HealthProfile, LastCheckup, AgeGroup, CheckupId, Period
  domain/repository/           ProfileRepository
  domain/service/              ProfileService, CoverageService, CoverageRules, exceptions with @ResponseStatus
```

```kotlin
@RestController
@RequestMapping("/profiles/{userId}")
class ProfilesController(private val profileService: ProfileService)

@Service
class ProfileService(
    private val profileRepository: ProfileRepository,
    private val coverageService: CoverageService,
)

interface ProfileRepository : CrudRepository<HealthProfile, Long> {
    fun findByUserId(userId: String): HealthProfile?
}
```

**Conventions:** from `docs/code-conventions.md`, the service keeps what doesn't depend on the language: the guiding rule, layers that call downwards, short functions, early returns, `val` over `var`, immutable data, naming and comments. Spring's constructor injection replaces factory functions, and `when` is fine, because in Kotlin it's an expression that the compiler checks for missing cases.

### API

All routes need Basic auth, except `GET /actuator/health`. The username is `termin-finder` and the password is the shared key.

| Route                             | Body    | Answers                                           |
| --------------------------------- | ------- | ------------------------------------------------- |
| `PUT /profiles/{userId}`          | Profile | 200 with the profile, 400                         |
| `GET /profiles/{userId}`          | —       | 200 with the profile, 404                         |
| `DELETE /profiles/{userId}`       | —       | 204                                               |
| `GET /profiles/{userId}/coverage` | —       | 200 with the coverage, 404                        |
| `GET /actuator/health`            | —       | 200 when the database is reachable, 503 otherwise |

`{userId}` is text that the consumer chooses, up to 64 characters. The bot will use the Telegram user ID.

A profile. Both fields are required, so that a misspelled `lastCheckups` can't erase the stored dates; `{}` means none. A check-up the user never had, or doesn't remember, is left out:

```json
{ "ageGroup": "35-59", "lastCheckups": { "skin": "2025", "dentist": "2026-H2" } }
```

Its coverage, as asked on 2026-12-17:

```json
[
  {
    "checkupId": "skin",
    "coveredNow": false,
    "coveredFrom": "2027",
    "coveredFromAge": null,
    "sourceUrl": "https://www.g-ba.de/downloads/62-492-4074/KFE-RL_2025-12-18_iK-2026-03-12.pdf",
    "sourceCheckedOn": "2026-12-17"
  },
  {
    "checkupId": "checkup",
    "coveredNow": true,
    "coveredFrom": null,
    "coveredFromAge": null,
    "…": "…"
  },
  {
    "checkupId": "dentist",
    "coveredNow": false,
    "coveredFrom": "2027-H1",
    "coveredFromAge": null,
    "…": "…"
  }
]
```

- Age groups: `18-34`, `35-59`, `60-74`, `75+`.
- Exactly one of these holds: `coveredNow` is true, `coveredFrom` is a year or half-year, or `coveredFromAge` is an age.
- For "I've been", the bot reads the profile, changes one date and sends it back.

### Rules

`CoverageRules.kt` is the only place that knows them. Each rule names its check-up, source, date last checked, and a frequency per age group: `NotYet(fromAge)`, `Once(againFromAge)` or `Every(periods)`.

| Check-up  | 18–34           | 35 and over     | Source, checked on 2026-12-17                                                                                                                              |
| --------- | --------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `skin`    | Not yet         | Every 2 years   | [KFE-RL § 29](https://www.g-ba.de/downloads/62-492-4074/KFE-RL_2025-12-18_iK-2026-03-12.pdf): again only after the calendar year that follows the last one |
| `checkup` | Once            | Every 3 years   | [GU-RL § 2](https://www.g-ba.de/downloads/62-492-2383/GU-RL_2020-11-20_iK-2021-02-12.pdf): not in the two calendar years after the last one                |
| `dentist` | Every half-year | Every half-year | [Federal Ministry of Health](https://www.bundesgesundheitsministerium.de/zahnvorsorgeuntersuchungen): from 18, once per half calendar year                 |

A check-up in period `p` is covered again from `p + interval`, and covered now once that period has started. `Period.kt` holds the arithmetic for years and half-years. The current period comes from a `Clock`, read in `Europe/Berlin`. Tests replace it with a fixed one.

### Stored data

```sql
create table health_profile (
  id        bigint generated always as identity primary key,
  user_id   text not null unique,
  age_group text not null
);

create table last_checkup (
  profile_id bigint not null references health_profile on delete cascade,
  checkup_id text not null,
  period     text not null, -- '2025' or '2026-H2'
  primary key (profile_id, checkup_id)
);
```

`HealthProfile` is an immutable data class that holds its `LastCheckup` entries. Spring Data JDBC saves both together in one transaction and replaces the old entries, which is what `PUT` needs. `PUT` looks up the existing profile first, to keep its `id`. Two first requests for one user at the same moment could make one fail with a 500; the user can try again. No consent record is stored: the bot sends a profile only after the user agrees (P03).

### Password and logs

- `WebSecurityConfig` has one in-memory user. Its password comes from `HEALTH_PROFILE_PASSWORD`.
- Exceptions thrown by the service never put an ID or a value in their message.
- Spring can log a rejected request with the rejected value, so the logger of its `DefaultHandlerExceptionResolver` is off. Tomcat's access logs stay off, as by default.
- Database errors can repeat a row. One `@ExceptionHandler` for `DataAccessException` logs the exception's class name only and answers 500. The database connection sets `logServerErrorDetail=false`, and Postgres runs with `log_error_verbosity=terse` and `log_min_error_statement=panic`.

### Build and checks

`health-profile-service/mise.toml` pins Temurin 25 and installs it when it's missing. mise already manages Bun and Node on this machine, Gradle keeps its cache, and the editor gets a JDK. Docker is still needed, for the Postgres that Testcontainers starts and for the image that Compose runs.

Two new commands in `.harness.json`:

| Command         | Runs                                                                     | Where                                      |
| --------------- | ------------------------------------------------------------------------ | ------------------------------------------ |
| `checkService`  | `mise -C health-profile-service exec -- ./gradlew check`: lint and tests | Done check, CI, and agents before a commit |
| `formatService` | `mise -C health-profile-service exec -- ./gradlew formatKotlin`          | By hand or by an agent, before a commit    |

- **Pre-commit:** the hook runs kotlinter's `lintKotlin` only when files in `health-profile-service/` are staged. The tests need Docker and take most of a minute, so they run in the done check and CI. The harness's stop gate doesn't recognise `.kt` files as code, so `AGENTS.md` tells agents to run `checkService` before each commit. The stop gate itself stays `lint` and `test`.
- **CI:** the existing `Lint and test` job gains a step that installs mise, and `doneGates` becomes `["lint", "typecheck", "test", "checkService"]`. The job keeps its name, which branch protection needs. GitHub's Ubuntu runners have Docker.
- Intents, plans, commit rules and protected paths work for Kotlin as they are. Biome and `tsc` stay for TypeScript only.

### Docker Compose

- `health-profile-db`: `postgres:18`, a volume at `/var/lib/postgresql`, a health check, no published port. Its password is fixed in `compose.yaml`, because only containers in this setup can reach it.
- `health-profile-service`: built from its own `Dockerfile` (a JDK stage that builds the jar, then a JRE image with a non-root user), on port 3002 inside and outside the container. The bot uses `http://health-profile-service:3002` in Compose and `http://localhost:3002` outside it. It waits for the database.
- `HEALTH_PROFILE_PASSWORD` comes from `.env`. Without it, only this service fails to start, with a clear message, and it gives up after 3 tries (`restart: on-failure:3`). The bot and Redis still start, because nothing uses the service until P03.

👤 To run the service in Compose, add the password to `.env`: `echo "HEALTH_PROFILE_PASSWORD=$(openssl rand -hex 32)" >> .env`. Agents can't read or change that file.

## Alternatives rejected

- **Its own repository:** one PR can change both sides here, with one CI and one harness. The service is reached only over HTTP, so it can be split out later.
- **FHIR now:** see ADR 0002. It costs time, and the bot would be its only consumer.
- **Building and testing in Docker:** nothing to install, but Testcontainers would need the Docker socket inside the build, every run would be slower, and the editor would have no JDK.
- **Generating controllers and DTOs from OpenAPI,** as the earlier project does: handwritten controllers show the Spring annotations and are easier to explain.
- **A custom key filter instead of Spring Security:** more code of our own for the same result.
- **JPA:** Spring Data JDBC has the same repository interfaces, works with immutable data classes and has no lazy loading to explain.
- **Storing the coverage or the next date:** a rule change would need a migration, and old rows could be wrong.

## Risks

- **Riskiest step:** the toolchain. Java, Gradle, kotlinter and Testcontainers are all new here, and kotlinter may lag behind this Kotlin version. T1 proves them together, locally and in CI, before any feature. If kotlinter doesn't work within 10 minutes, it goes to Cut.
- **Wrong coverage:** users would rely on it. T2 tests every age group and both sides of each boundary, including New Year in Berlin while it's still December in UTC.
- **Turning 35 soon after a general check-up:** someone who went at 34 sees "covered from age 35", although the two-year wait still applies then. The coverage is right once they change their age group, and the service can't know their birthday. Accepted.
- **Health data in logs:** T4 captures the log output during invalid and failing requests and searches it for the ID and the profile.
- **Rules change:** G-BA's review runs until the end of 2027. Each rule's date shows when it was last checked; nothing reminds anyone to check. A rule that changed from years to half-years would need a migration of the stored dates.
- **Slower CI:** downloading Java and the Gradle dependencies adds a few minutes to each run. The job's limit goes from 10 to 15 minutes.

## Changed files

- `health-profile-service/`
- `compose.yaml`
- `.dockerignore`
- `.gitignore`
- `.env.example`
- `ROADMAP.md`
- `docs/intents/preventive-checkups.md`
- `docs/adr/0002-kotlin-health-profile-service.md`
- `.harness.json`
- `.husky/pre-commit`
- `.github/workflows/ci.yml`
- `README.md`
- `AGENTS.md`
- `docs/code-conventions.md`

## Tasks

Tests are in `health-profile-service/src/test/kotlin/`. Tests that start the app are named `…IntTest`.

- [x] **T1 – Skeleton**: Gradle project, `mise.toml`, kotlinter, first migration, `/actuator/health` against Postgres in Testcontainers, build folders in `.gitignore`, the two commands, the pre-commit hook and CI. Then push and open a draft PR, because CI runs only on PRs, and wait for it to pass before T2 · covers: AC-14 · test: `HealthIntTest` and the CI run
- [x] **T2 – Coverage rules**: age groups, periods, rules and `CoverageService`, with tests that don't start Spring · covers: AC-5, AC-6, AC-7, AC-8, AC-9 · test: `CoverageServiceTest`, `PeriodTest`
- [x] **T3 – Password**: `WebSecurityConfig` and the check at startup, before any route exists. Tests use an obviously fake password, so the secret scan ignores it · covers: AC-11 · test: `SecurityIntTest` (401 without the password, 404 with it on an unknown path, no start with a short one)
- [x] **T4 – Profiles and coverage**: the four routes, validation, repository and log settings · covers: AC-1, AC-2, AC-3, AC-4, AC-10, AC-12 · test: `ProfilesControllerIntTest`, `LogPrivacyIntTest` (unreadable body, invalid period, failing database)
- [x] **T5 – Docker Compose**: Dockerfile, the two containers and the password in `.env.example` · covers: AC-12, AC-13 · test: by hand, with a throwaway password, in a separate Compose project (`-p health-profile-test`) with only these two containers, so the bot doesn't start and no real volume is touched: `PUT`, restart, `GET`, `DELETE`, then a duplicate insert with `psql`. No ID may appear in either log. Remove that project's volume afterwards
- [x] **T6 – Docs**: README (configuration, Compose, structure, commands), `AGENTS.md` (stack, commands), a short Kotlin section in `docs/code-conventions.md`; plan status → Done · covers: — · test: —

## Decisions

- The controller has one dependency, `ProfileService`. It checks the dates against the rules and asks `CoverageService` for the coverage, so the controller only converts between JSON and entities.
- `Period` is read once, from JSON or the database, and the rest of the code works with it as a value. Two small converters store it as text, such as `2026-H2`, the same as in the API.
- The service treats "never" and "I don't remember" alike: no date, so covered now. Whether the bot tells users about that difference is for P03.
- Tests and code are committed together, as in P01.
- The database stores the names of the Kotlin constants, such as `AGE_35_59`, so renaming one needs a migration. The API uses `35-59`.
- Only `PUT` checks the length of the user ID. The other routes answer as they do for any user without a profile.
- The service's own folder has a `.dockerignore`, and the root one leaves the folder out of the bot's image.
- kotlinter is at 6.0.0, although it's only days old: 5.7 fails with Kotlin 2.4.
- T1 leaves out the Security and Validation libraries. T3 and T4 add them along with the code that needs them.
- The PR opens as a draft after T1 instead of after the done check, to prove the toolchain in CI early. It stays a draft until the done check passes.

## Cut

- A password per consumer and more profile data: for when a second consumer exists.
- Gradle caching in CI.
- A list of users whose check-up is covered again: P04 adds it if it needs it.
- If time runs out: kotlinter first. The tests, the password and the log rules stay.
