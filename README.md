# Termin Finder

A Telegram bot (@TerminFinderBot) that finds free appointments for preventive services in Berlin on Doctolib, for people with public insurance: skin cancer screening, general check-up, dentist check-up and COVID-19 vaccination. Written in TypeScript and run with [Bun](https://bun.com).

## Bot commands

| Command     | What it does                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `/start`    | Explains the bot                                                                                           |
| `/termin`   | Asks for a service and shows up to 3 free slots at each practice, with booking links                       |
| `/watch`    | Asks for a service, checks it 3 times a day for 3 days and sends new free slots                            |
| `/checkups` | Shows which check-ups public insurance covers for the user now, and from when the others are covered again |
| `/trends`   | Shows whether COVID-19, flu and RSV are rising in Berlin's wastewater, with a search for each vaccination  |
| `/stop`     | Ends all checks and deletes the user's data, including their check-up answers                              |

A user can watch several services at once. Each watch runs for 3 days, because the bot can't know whether a user has booked. It only sends a message when there are slots the user has not seen yet. The message lists everything that is free and marks the new slots, and each message has a button to stop that watch. After 3 days the bot asks whether to keep checking for 3 more.

`/termin` lists the check-ups, then the vaccinations (COVID-19, flu and RSV). Each button says how many practices the bot searches, or "Doctolib link" when it has none: such a service replies with a Doctolib search in Berlin instead. `/watch` lists only the services with practices.

`/checkups` first asks for consent, then for the user's age group and when they last had a skin cancer screening, a general check-up and a dentist check-up. It stores the answers in the health profile service only after the last one. The overview says what insurance covers, with the official source of each rule, and never says that someone needs a check-up. For each check-up covered now it has a button to search for it, as `/termin` does, and one to record that the user has had it. "Change answers" asks the questions again.

A check-up that is covered again from a later year or half-year has a 🔔 button: the bot then sends one message on the morning it is covered again, with a button to search for it. 🔕 cancels a reminder. Reminders are stored with the answers, and `/stop` deletes them too.

`/trends` shows, for COVID-19, flu and RSV, whether the virus load in Berlin's wastewater is rising, falling or steady, with the date of the latest measurement. It names its source, the Robert Koch Institute's [AMELAG wastewater surveillance](https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG) (CC BY 4.0), says what public insurance covers for each vaccination, and has a search button for each. It never says that someone should get vaccinated, and stores nothing about the user. For the full picture, see the RKI's [weekly report](https://robert-koch-institut.github.io/Abwassersurveillance_AMELAG_-_Wochenbericht/).

The trend is the bot's own rule, because the RKI publishes no trend label. For each of Berlin's treatment plants it takes the RKI's smoothed curve on the day of the latest measurement and 7 days before, weighted by the people connected to the plant: +20 % or more is rising, −20 % or less is falling, anything between is steady. A plant whose lab changed during that week is left out. Flu takes the stronger trend of influenza A and B. When at least half of the plants measure below the limit of quantification, the trend says "hardly detectable"; a measurement older than 21 days says "no recent data".

The bot never books anything, and only answers in private chats.

## How it works

The project runs as two processes that share a Redis instance:

- **Web app** (`src/index.ts`): receives bot commands from Telegram and answers them. Choosing a service in `/watch` stores the user's chat ID, the service, the end date and the slots already sent in Redis. `/checkups` stores the user's answers in the health profile service, under their chat ID.
- **Jobs worker** (`src/jobs/`): runs scheduled jobs with [Bull](https://github.com/OptimalBits/bull), a Redis-backed job queue.
  - **Appointment search**, every day at 9:00, 13:00 and 18:00 Berlin time: searches each watched service once for everyone watching it, and not at all when nobody is.
  - **Reminders**, every day at 10:00 Berlin time: asks the health profile service which reminders are due, sends each one and deletes it.
  - **Virus trends**, every day at 7:00 Berlin time, and once at start when none are stored: streams the AMELAG file (about 60 MB) from GitHub, keeps Berlin's last 5 weeks, and stores the trends in Redis for 8 days. A failed download is tried twice more; the trends stored before stay until then.
  - **Health check**, every minute: requests `URL/api/health`, to confirm the web app is reachable from outside.

### Health profile service

`health-profile-service/` is a separate Kotlin service with its own Postgres. It stores a user's age group and when they last had each check-up, and works out which check-ups public insurance covers now, or from when. It also stores reminders and says which ones are due.

It knows nothing about Telegram, so other apps could use it too. It stores only facts and works out the coverage on every request, so a changed rule applies to everyone at once. The rules are in `domain/service/CoverageRules.kt`, each with its official source and the date it was last checked.

| Route                                             | Does                                               |
| ------------------------------------------------- | -------------------------------------------------- |
| `PUT /profiles/{userId}`                          | Stores a profile in place of the earlier one       |
| `GET /profiles/{userId}`                          | Returns the profile, with its reminders            |
| `DELETE /profiles/{userId}`                       | Deletes everything about the user                  |
| `GET /profiles/{userId}/coverage`                 | Says which check-ups are covered now, or from when |
| `PUT /profiles/{userId}/reminders/{checkupId}`    | Stores a reminder for a check-up                   |
| `DELETE /profiles/{userId}/reminders/{checkupId}` | Deletes a reminder                                 |
| `GET /reminders/due`                              | Lists the reminders whose check-up is covered now  |
| `GET /actuator/health`                            | Says whether the service can reach its database    |

All routes except the health check need Basic auth, with the username `termin-finder` and `HEALTH_PROFILE_PASSWORD`. A profile looks like this:

```json
{
  "ageGroup": "35-59",
  "lastCheckups": { "skin": "2025", "dentist": "2026-H2" }
}
```

User IDs and profiles never appear in the logs, also when a request fails. The design and its reasons are in `docs/specs/002-health-profile-service/plan.md` and `docs/adr/0002-kotlin-health-profile-service.md`.

### Limits on Doctolib requests

Doctolib has no public API. The bot uses the request behind its booking calendar, which is undocumented and may change, so it asks as little as possible:

- A search sends one request per practice, or two when the next 5 days are full. It asks one practice at a time, and only because a user asked for it.
- Each user can search once a minute, across all services.
- After a 403 or 429 response, all searches pause for 24 hours and the bot replies with a Doctolib link instead.
- Requests identify themselves as `termin-finder-bot`.

### Schedules and webhook

The schedules are stored in Redis, so running more than one worker does not repeat a search.

Telegram delivers bot commands to a webhook, so the web app must be reachable at a public HTTPS `URL`. Locally, `bun run tunnel` provides one.

## Install

Requires Bun 1.4 or later and a Redis instance. The health profile service also needs [mise](https://mise.jdx.dev), which installs Java 25 the first time it's used, and Docker, which its tests use for Postgres.

```sh
mise use bun@latest     # or see bun.com for other installers
cp .env.example .env    # first time only: this overwrites an existing .env
bun install
```

## Configuration

Bun reads environment variables from `.env`.

| Variable                  | Purpose                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `TELEGRAM_BOT_TOKEN`      | Bot token from @BotFather                                                                                              |
| `URL`                     | Public HTTPS address of the app, used for the webhook                                                                  |
| `REDIS_URL`               | Redis connection string, such as `redis://localhost:6379`                                                              |
| `DOCTOLIB_API_URL`        | Doctolib base URL                                                                                                      |
| `PORT`                    | HTTP port, `3001` by default                                                                                           |
| `LOG_LEVEL`               | `error`, `warn`, `info` or `debug`                                                                                     |
| `PRETTY_LOGS`             | `true` for indented JSON logs                                                                                          |
| `ENVIRONMENT`             | Name shown in the REPL prompt                                                                                          |
| `HEALTH_PROFILE_PASSWORD` | Password for the health profile service, at least 32 characters. Create one with `openssl rand -hex 32`                |
| `HEALTH_PROFILE_URL`      | Address of the health profile service, such as `http://localhost:3002`                                                 |
| `HEALTH_PROFILE_TODAY`    | Demo only: the health profile service works out coverage as on this date, such as `2027-01-04`. Leave it out otherwise |
| `AMELAG_URL`              | Optional: where the worker downloads the RKI's wastewater data. The file on GitHub by default                          |

Starting the web app points the bot's webhook at `URL`. Use a separate bot token and Redis for development.

### Adding a practice

Practices are listed by hand in `src/config/practices.ts`:

1. Open the practice on Doctolib and choose the appointment type, for people with public insurance, until the calendar appears.
2. In the browser's developer tools, find the `availabilities` request in the Network tab.
3. Copy `practice_ids`, `agenda_ids` and `visit_motive_id` from its URL, and the address of the practice's page as `bookingUrl`.
4. Set `serviceId` to one of the services in `src/config/preventive-services.ts`.

IDs can go out of date, which may look like a practice without free slots, so check the list now and then.

## Start

```sh
bun run tunnel       # terminal 1: exposes port 3001 at https://rgcunha-termin-finder.loca.lt
bun run start        # terminal 2: runs the web app and restarts it on changes
bun run start:jobs   # terminal 3: runs the appointment search and health check
```

The tunnel address must match `URL`. Check that the app is up with `curl localhost:3001/api/health`.

## Commands

| Command              | Purpose                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `bun run start`      | Run the web app and restart it on changes                                 |
| `bun run prod`       | Run the web app without watching for changes                              |
| `bun run start:jobs` | Run the jobs worker and restart it on changes                             |
| `bun run tunnel`     | Expose port 3001 publicly                                                 |
| `bun run repl`       | Open a console with the clients and services                              |
| `bun run reminders`  | Send the due reminders once, outside the schedule. It messages real users |
| `bun run lint`       | Type-check with TypeScript and lint with Biome                            |
| `bun run format`     | Format and apply safe fixes with Biome                                    |
| `bun run test`       | Run the tests                                                             |

For the health profile service, run these from the repository's root folder:

| Command                                                         | Purpose                                                             |
| --------------------------------------------------------------- | ------------------------------------------------------------------- |
| `mise -C health-profile-service exec -- ./gradlew check`        | Lint and test                                                       |
| `mise -C health-profile-service exec -- ./gradlew formatKotlin` | Format the Kotlin code                                              |
| `mise -C health-profile-service exec -- ./gradlew bootRun`      | Run it, with Postgres and `HEALTH_PROFILE_PASSWORD` set up yourself |

Bun runs the TypeScript directly, so there is no build step. TypeScript is only used for type checking. A pre-commit hook runs the type check and Biome on staged files, and lints the health profile service when its files are staged.

## Start (with Docker)

[compose.yaml](compose.yaml) runs the web app, the jobs worker, a Redis instance, the tunnel, and the health profile service with its Postgres. Settings come from `.env`, except `REDIS_URL` and `HEALTH_PROFILE_URL`, which point at the containers.

```sh
docker compose up --build
```

- Active watches are kept in the `redis-data` volume, and health profiles in `health-profile-data`.
- The health profile service is on `localhost:3002`, and other containers reach it at `http://health-profile-service:3002`. Without `HEALTH_PROFILE_PASSWORD` in `.env`, it stops after 3 tries and everything else still starts; `/checkups` then says it can't reach the answers.
- Its Postgres has no published port, so only these containers can reach it.
- Redis is also published on `localhost:6379`, so `bun run start` and `bun run start:jobs` on the host can use it with `REDIS_URL=redis://localhost:6379`.
- If the tunnel can't get the `rgcunha-termin-finder` subdomain, it gets a random one, and the bot stops receiving commands. Check the `tunnel` logs and update `URL` in `.env` if needed.

To run only the web app image against an existing Redis:

```sh
docker build . -t termin-finder
docker run --env-file .env -p 3001:3001 termin-finder
```

### Demo: a reminder without waiting

The health profile service can work out coverage as on another day. To show a reminder:

1. In `/checkups`, press "✅ I've had my dentist check-up", then 🔔 for it. It's covered again from the next half-year.
2. Add `HEALTH_PROFILE_TODAY=2027-01-04` (any day in that half-year) to `.env`, then `docker compose up -d health-profile-service`. Its log warns that the date is fixed. Don't press check-up buttons meanwhile: the bot still uses the real date.
3. Run `docker compose run --rm worker bun run reminders`. The reminder arrives in Telegram.
4. Remove `HEALTH_PROFILE_TODAY` from `.env` and run `docker compose up -d health-profile-service` again.

## Project structure

| Path                         | Contents                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `src/index.ts`               | Web app entry point: startup and shutdown                                               |
| `src/server.ts`              | Express server: webhook and `GET /api/health`                                           |
| `src/services/bot/`          | Telegram: commands, buttons and messages from the jobs worker                           |
| `src/services/appointments/` | Doctolib search (`slot.ts` per practice, `appointment.ts` across practices) and watches |
| `src/services/checkups/`     | `/checkups`: consent, questions, overview and reminders                                 |
| `src/services/trends/`       | `/trends`: the trend rule, the stored trends and the reply                              |
| `src/services/`              | Shared: replies to commands (`commands.ts`), message formatting, logging                |
| `src/clients/`               | Doctolib, Redis, health profile and AMELAG clients                                      |
| `src/config/`                | The preventive services, their practices and the time zone                              |
| `src/jobs/`                  | Jobs worker: appointment search, reminders, virus trends, health check                  |
| `bin/repl.ts`                | Interactive console                                                                     |
| `health-profile-service/`    | Health profile service, in Kotlin with Spring Boot                                      |
