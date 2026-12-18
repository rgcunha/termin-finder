# System architecture in 2021

How the bot worked at `ae2830e` (5 June 2021), the last commit before Claude co-authored any. This is a historical snapshot and isn't kept up to date. For how it looks now, see [the 2026 architecture](architecture-2026.md).

```mermaid
flowchart LR
  user(["User"])
  telegram["Telegram<br/>Bot API"]

  subgraph app["Termin Finder (Node.js 14, TypeScript)"]
    subgraph web["Web process: src/index.ts"]
      server["Express server<br/>webhook + /api/health"]
      bot["Telegraf bot<br/>/start, /stop, broadcast"]
      poller["Search timer<br/>setInterval"]
    end
    worker["Jobs worker: src/jobs/index.ts<br/>Bull + throng"]
  end

  redis[("Redis")]
  doctolib["Doctolib<br/>web API"]

  user <-->|"commands and messages"| telegram
  telegram -->|"POST /api/hooks/‹secret›"| server
  server -->|"updates"| bot
  bot -->|"setWebhook, sendMessage"| telegram
  bot -->|"add, delete and list users"| redis
  poller -->|"slots found: broadcast"| bot
  poller -->|"GET booking and<br/>availabilities (JSON)"| doctolib
  worker -->|"GET /api/health<br/>every minute"| server
  worker <-->|"health check queue"| redis

  classDef external fill:#fff3e0,stroke:#e65100,color:#000
  classDef internal fill:#e3f2fd,stroke:#1565c0,color:#000
  classDef store fill:#e8f5e9,stroke:#2e7d32,color:#000
  class telegram,doctolib external
  class server,bot,poller,worker internal
  class redis store
```

Blue is our code, orange is a third party, green is the data store.

## What happened when

- **Startup:** the web process registered its webhook URL with Telegram, started the timer and sent "Hello 👋" to every user. On shutdown it sent "Going to sleep.. 😴".
- **`/start` and `/stop`:** Telegram posted the command to the webhook. The bot saved the user's ID and chat ID in Redis, or deleted them.
- **Search:** every `FETCH_INTERVAL` (10 seconds in `.env.example`), the timer asked Doctolib about seven practice entries at Berlin's COVID-19 vaccination centres. It searched even when nobody was subscribed.
- **Notification:** every practice with a date was sent to every user with a Doctolib link. Nothing recorded what had already been sent, so the same date was repeated on each search. Users booked on Doctolib themselves.
- **Health check:** the worker's only job was to call the web app's public Heroku URL once a minute. Searches didn't go through the queue.

## Hosting

The app ran on Heroku, until Heroku deleted the account for inactivity. The `Procfile` only declared the web process, so the worker had no Heroku process type and ran through its `npm run start:jobs` script. Locally, `localtunnel` gave Telegram a public URL to reach the webhook.
