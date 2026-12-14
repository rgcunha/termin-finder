# Termin Finder

A Node.js service to find doctor appointments. Once an appointment has been found a notification will be sent to the Telegram bot: @TerminFinderBot

## Install

Requires Node.js 26 (see `.nvmrc`) and a Redis instance.

```sh
mise use node@26   # or: nvm install
cp .env.example .env   # first time only: this overwrites an existing .env
npm install
```

## Start

The web server runs on port `3001` by default unless a different value is specified in `PORT` env variable. Environment variables are read from `.env`.

```sh
npm run tunnel
npm start
```

Other commands:

| Command              | Purpose                                 |
| -------------------- | --------------------------------------- |
| `npm run build`      | Compile to `dist/`                      |
| `npm run prod`       | Run the compiled app                    |
| `npm run start:jobs` | Run the health check worker             |
| `npm run repl`       | Open a console with the services loaded |
| `npm run lint`       | Type-check and lint                     |
| `npm test`           | Run the tests                           |

## Start (with Docker)

Build the app first: the image copies `dist/`.

```sh
npm run build
docker build . -t termin-finder
docker run --env-file .env -p 3001:3001 termin-finder
```
