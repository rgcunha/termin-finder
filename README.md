# Termin Finder

A TypeScript service, run with [Bun](https://bun.com), that looks for free doctor appointments on Doctolib and announces them through a Telegram bot: @TerminFinderBot

> **Status:** the searched providers (Berlin COVID-19 vaccination centres) closed, and Doctolib's booking endpoint now rejects the app's requests. Searches fail until the providers are updated.

## How it works

1. Users send `/start` to the bot to subscribe and `/stop` to unsubscribe. Subscribers are stored in Redis.
2. Every `FETCH_INTERVAL` milliseconds, the app asks Doctolib for the next free date at each configured practice.
3. Every practice with a free date is sent to all subscribers, on every check. Already-announced dates are not remembered.

Telegram delivers bot commands to a webhook, so the app must be reachable at a public HTTPS `URL`. Locally, `bun run tunnel` provides one.

## Install

Requires Bun 1.4 or later and a Redis instance.

```sh
mise use bun@latest     # or see bun.com for other installers
cp .env.example .env    # first time only: this overwrites an existing .env
bun install
```

## Configuration

Bun reads environment variables from `.env`.

| Variable             | Purpose                                                   |
| -------------------- | --------------------------------------------------------- |
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather                                 |
| `URL`                | Public HTTPS address of the app, used for the webhook     |
| `REDIS_URL`          | Redis connection string, such as `redis://localhost:6379` |
| `DOCTOLIB_API_URL`   | Doctolib base URL                                         |
| `FETCH_INTERVAL`     | Milliseconds between searches                             |
| `PORT`               | HTTP port, `3001` by default                              |
| `LOG_LEVEL`          | `error`, `warn`, `info` or `debug`                        |
| `PRETTY_LOGS`        | `true` for indented JSON logs                             |
| `ENVIRONMENT`        | Name shown in the REPL prompt                             |

Starting the app points the bot's webhook at `URL` and messages every subscriber. Use a separate bot token and Redis for development.

## Start

```sh
bun run tunnel   # terminal 1: exposes port 3001 at https://rgcunha-termin-finder.loca.lt
bun run start    # terminal 2: runs the app and restarts it on changes
```

The tunnel address must match `URL`. Check that the app is up with `curl localhost:3001/api/health`.

## Commands

| Command              | Purpose                                        |
| -------------------- | ---------------------------------------------- |
| `bun run start`      | Run the app and restart it on changes          |
| `bun run prod`       | Run the app without watching for changes       |
| `bun run start:jobs` | Run the health check worker (see below)        |
| `bun run tunnel`     | Expose port 3001 publicly                      |
| `bun run repl`       | Open a console with the clients and services   |
| `bun run lint`       | Type-check with TypeScript and lint with Biome |
| `bun run format`     | Format and apply safe fixes with Biome         |
| `bun run test`       | Run the tests                                  |

Bun runs the TypeScript directly, so there is no build step. TypeScript is only used for type checking. A pre-commit hook runs the type check and Biome on staged files.

The health check worker pings a hard-coded Heroku address every minute, to keep the former Heroku deployment awake. It needs Redis.

## Start (with Docker)

[compose.yaml](compose.yaml) runs the app, a Redis instance and the tunnel together. Settings come from `.env`, except `REDIS_URL`, which points at the Redis container.

```sh
docker compose up --build
```

- Subscribers are kept in the `redis-data` volume between runs.
- Redis is also published on `localhost:6379`, so `bun run start` on the host can use it with `REDIS_URL=redis://localhost:6379`.
- If the tunnel can't get the `rgcunha-termin-finder` subdomain, it gets a random one, and the bot stops receiving commands. Check the `tunnel` logs and update `URL` in `.env` if needed.

To run only the app image against an existing Redis:

```sh
docker build . -t termin-finder
docker run --env-file .env -p 3001:3001 termin-finder
```

## Project structure

| Path            | Contents                                      |
| --------------- | --------------------------------------------- |
| `src/index.ts`  | Entry point: polling, startup and shutdown    |
| `src/server.ts` | Express server: webhook and `GET /api/health` |
| `src/services/` | Bot, appointment search, subscribers, logging |
| `src/clients/`  | Doctolib and Redis clients                    |
| `src/jobs/`     | Health check worker                           |
| `bin/repl.ts`   | Interactive console                           |
