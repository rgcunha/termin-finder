# Termin Finder

A Node.js service to find doctor appointments. Once an appointment has been found a notification will be sent to the Telegram bot: @TerminFinderBot

## Install

Requires [Bun](https://bun.com) 1.4 or later and a Redis instance. Bun runs the TypeScript directly, so there is no build step.

```sh
mise use bun@latest     # or see bun.com for other installers
cp .env.example .env    # first time only: this overwrites an existing .env
bun install
```

## Start

The web server runs on port `3001` by default unless a different value is specified in `PORT` env variable. Bun reads environment variables from `.env`.

```sh
bun run tunnel
bun run start
```

Other commands:

| Command              | Purpose                                  |
| -------------------- | ---------------------------------------- |
| `bun run prod`       | Run without watching for changes         |
| `bun run start:jobs` | Run the health check worker              |
| `bun run repl`       | Open a console with the services loaded  |
| `bun run lint`       | Type-check (TypeScript) and lint (Biome) |
| `bun run format`     | Format and fix lint issues with Biome    |
| `bun run test`       | Run the tests                            |

## Start (with Docker)

```sh
docker build . -t termin-finder
docker run --env-file .env -p 3001:3001 termin-finder
```
