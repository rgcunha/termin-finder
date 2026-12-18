# System architecture in 2026

How the bot works at `9a766f7` (18 December 2026), drawn the same way as [the 2021 architecture](architecture-2021.md). This is a snapshot and isn't kept up to date; for the current code, see "Project structure" in the `README.md`.

```mermaid
flowchart TB
  user(["User"])
  telegram["Telegram<br/>Bot API"]

  subgraph app["Termin Finder (Bun, TypeScript)"]
    subgraph web["Web process: src/index.ts"]
      server["Express server<br/>webhook + /api/health"]
      bot["Bot service<br/>commands and buttons"]
      services["Feature services<br/>appointments, checkups, trends"]
    end
    subgraph jobs["Jobs worker: src/jobs/index.ts"]
      worker["Bull queues<br/>appointment search,<br/>reminders, trends,<br/>health check"]
    end
  end

  doctolib["Doctolib<br/>web API"]
  redis[("Redis")]

  subgraph profile["Health profile service (Kotlin, Spring Boot)"]
    hps["REST API<br/>profiles, coverage, reminders"]
    postgres[("PostgreSQL")]
  end

  amelag["RKI AMELAG<br/>wastewater data on GitHub"]

  user <-->|"commands, buttons, messages"| telegram
  telegram -->|"POST /api/hooks/‹secret›"| server
  server -->|"updates"| bot
  bot -->|"setWebhook, replies"| telegram
  bot -->|"commands"| services
  services -->|"/termin: GET availabilities"| doctolib
  services -->|"watches, cooldowns,<br/>search pause, trends"| redis
  services -->|"/checkups: HTTP + Basic auth"| hps
  hps -->|"profiles and reminders"| postgres
  worker -->|"new slots, reminders"| telegram
  worker -->|"watch searches, 3 times a day"| doctolib
  worker <-->|"queues, watches, trends"| redis
  worker -->|"due reminders, daily"| hps
  worker -->|"download TSV, daily"| amelag
  server <-->|"GET /api/health<br/>every minute"| worker

  classDef external fill:#fff3e0,stroke:#e65100,color:#000
  classDef internal fill:#e3f2fd,stroke:#1565c0,color:#000
  classDef store fill:#e8f5e9,stroke:#2e7d32,color:#000
  classDef added stroke-width:4px,stroke-dasharray:6 3
  class telegram,doctolib,amelag external
  class server,bot,services,worker,hps internal
  class redis,postgres store
  class hps,postgres,amelag added
```

Blue is our code, orange is a third party and green is a data store, as in 2021. A thick dashed border marks a component that didn't exist in 2021.

## What changed since 2021

- **Searches moved to the worker.** The web process no longer searches on a timer. Searches happen only when a user asks for them: `/termin` runs one at once, and `/watch` has the worker search 3 times a day (9:00, 13:00 and 18:00 Berlin time) for 3 days. Only practices of watched services are searched, one at a time.
- **No more repeated alerts.** Each watch remembers the slots it has sent, so users only hear about new slots.
- **Doctolib limits.** `/termin` works once a minute per user. After a 403 or 429 from Doctolib, a flag in Redis pauses searches in both processes for 24 hours.
- **The bot sends messages from both processes.** The web process answers commands and buttons. The worker sends new slots, asks whether to keep watching when a watch ends, and sends check-up reminders.
- **Health profile service (new).** A separate Kotlin service, with its own PostgreSQL database, stores each user's age group and last check-ups. It works out which check-ups public insurance covers and when, and it keeps the reminders the user asked for. `/checkups` reads and updates it; the worker asks it for due reminders at 10:00 every day. See [ADR 0002](../adr/0002-kotlin-health-profile-service.md).
- **Virus trends (new).** At 07:00 every day the worker downloads the RKI's AMELAG wastewater file and stores Berlin's COVID-19, flu and RSV trends in Redis. `/trends` only reads from Redis.
- **`/stop` deletes everything:** the user's watches in Redis and their profile in the health profile service.
- **The health check is unchanged:** the worker still calls the web app's public URL once a minute, when `URL` is set.

## Hosting

`compose.yaml` runs everything: the web app, the worker, Redis, a `localtunnel` container that gives Telegram a public URL for the webhook, the health profile service and its PostgreSQL. The `Procfile` now declares both the web process and the worker.
