# 001 – Choose a service in /termin and /watch: Plan

- **Status:** Done
- **Intent:** docs/intents/preventive-checkups.md
- **Roadmap:** P01
- **Timebox:** about 1 hour of the intent's half day, including review

## Acceptance criteria

"Service" means one of: skin cancer screening, general check-up, dentist check-up, COVID-19 vaccination.

- AC-1: WHEN a user sends `/termin` THE bot SHALL show one button per service, without searching or starting the cooldown.
- AC-2: WHEN a user chooses a service THE bot SHALL search only that service's practices and name the service in its reply.
- AC-3: WHEN a search finds nothing THE bot SHALL say so and offer a button to keep looking for that service for 3 days.
- AC-4: WHEN a user chooses a service that has no practices yet, in `/termin` or `/watch`, THE bot SHALL reply with that service's Doctolib link, without contacting Doctolib, starting the cooldown or starting a watch.
- AC-5: THE bot SHALL allow each user one search a minute, counted across all services.
- AC-6: WHEN a search fails or searches are paused THE bot SHALL say so and link to that service on Doctolib.
- AC-7: WHEN a user sends `/watch` THE bot SHALL show one button per service. WHEN they choose one THE bot SHALL watch it for 3 days. A user can watch several services, and choosing a watched one again restarts only that watch.
- AC-8: WHEN the scheduled job runs THE worker SHALL search each service with an active watch once, one after the other, and no other service. It SHALL message a user only when there are slots they haven't seen, naming the service, listing every free slot and marking the new ones.
- AC-9: WHEN a watch ends THE bot SHALL ask whether to keep looking for that service. "Yes" restarts that watch, and neither answer affects the user's other watches.
- AC-10: WHEN a user presses "I'm done" THE bot SHALL end the watch for that service only.
- AC-11: WHEN a user sends `/stop` THE bot SHALL end all their watches and delete them, including one saved before this change.
- AC-12: WHEN a user presses a button from an older version, or one for an unknown service, THE bot SHALL say that it no longer works.

## UI states

Telegram messages only, so there are no HTML mockups. `[ ]` is a button.

| State             | Message                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `/termin`         | What would you like to book? `[Skin cancer screening]` `[General check-up]` `[Dentist check-up]` `[COVID-19 vaccination]` |
| `/watch`          | What should I keep looking for? (same buttons)                                                                            |
| Slots found       | 📆 Skin cancer screening: free slots, then practices, times and links as today                                            |
| Nothing free      | Skin cancer screening: no free slots right now. `[Keep looking for 3 days]`                                               |
| No practices yet  | Skin cancer screening: I don't know any practices for this yet. You can look on Doctolib: link                            |
| Cooldown          | You can search once a minute. Please try again in a moment.                                                               |
| Paused or failed  | As today, with the link for the chosen service                                                                            |
| Watch started     | 👀 Skin cancer screening: I'll check every day at 9:00, 13:00 and 18:00 until Sun 20 Dec …                                |
| Watch found slots | As "Slots found", with 🆕 after each new slot (not in the first message) and `[✅ I'm done, stop checking]`               |
| Watch over        | ⌛ Skin cancer screening: your 3 days are over. Should I keep checking for 3 more? `[Yes, 3 more days]` `[No, stop]`      |
| Done, or "No"     | Skin cancer screening: I've stopped checking.                                                                             |
| Old button        | This button no longer works. Send /termin or /watch.                                                                      |

## Approach

A new config file lists the four services, and each practice gets a `serviceId`. The appointment search, the watches and the messages take a service where they assumed COVID-19 before. Commands return a reply with optional buttons instead of plain text, so that they can be tested without Telegram. `bot.ts` turns replies into Telegram messages and button presses into commands.

## Technical design

### Types

```ts
// src/config/preventive-services.ts
export type ServiceId = "skin" | "checkup" | "dentist" | "covid";
export type PreventiveService = { id: ServiceId; name: string; searchUrl: string };

// src/config/practices.ts: Practice gains
serviceId: ServiceId;

// src/services/appointment.ts
searchAppointments(serviceId: ServiceId): Promise<Appointment[]>; // was searchVaccinationAppointments()
hasPractices(serviceId: ServiceId): boolean;

// src/services/watch.ts: Watch gains serviceId
startWatch(chatId: string, serviceId: ServiceId): Promise<Watch>;
stopWatch(chatId: string, serviceId: ServiceId): Promise<void>;
stopWatches(chatId: string): Promise<void>; // used by /stop

// src/services/commands.ts
export type Button = { text: string; action: string };
export type Reply = { text: string; buttons?: Button[] };

// src/services/message.ts
formatAppointments(service: PreventiveService, appointments: Appointment[]): string;

// src/services/bot.ts: exports this type, the instance `botService` and the factory as default
export type BotService = {
  handleWebhook(): Handler; // used by src/middleware/webhook.ts
  handleUpdate(update: Update): Promise<void>; // used by the tests
  registerWebhook(): Promise<true>; // used by src/index.ts
  sendSlots(chatId: string, serviceId: ServiceId, appointments: Appointment[]): Promise<void>;
  askToWatchAgain(chatId: string, serviceId: ServiceId): Promise<void>; // both used by the worker
};
```

They are called "preventive services" because `src/services/` already means something else.

### Buttons

| Action               | Does                                                                        |
| -------------------- | --------------------------------------------------------------------------- |
| `termin:<serviceId>` | Search now                                                                  |
| `watch:<serviceId>`  | Start or restart the watch                                                  |
| `again:<serviceId>`  | Restart the watch and replace the "keep checking?" question with the answer |
| `done:<serviceId>`   | End the watch and remove the message's buttons                              |
| anything else        | Reply that the button no longer works                                       |

Button data comes from outside, so the service ID is looked up in the config before use. Every press is answered before the search starts, so that Telegram stops showing it as loading. In production, that answer also ends Telegram's request, so a crash during the search loses the press. That is acceptable: the user can press again.

### Scheduled job

```mermaid
sequenceDiagram
  participant Job as Appointment search job
  participant Watches as Watch service
  participant Search as Appointment service
  participant Bot
  Job->>Watches: getWatches()
  loop each service with an active watch, one at a time
    Job->>Search: searchAppointments(serviceId)
  end
  Job->>Watches: getWatches() again
  loop each watch
    Job->>Bot: new slots for its service, or "keep checking?"
  end
```

### Stored data

- Key: `termin-finder:watch:<serviceId>:<chatId>` (was `termin-finder:watch:<chatId>`), with the same expiry of 4 days.
- `getWatches()` asks for the keys of each service, so it never picks up a watch in the old format.
- **No migration:** a watch saved before this change is no longer checked and expires within 4 days. `/stop` deletes the old key too. This assumes that nobody but the owner has an active watch when this is deployed.

### Testing the buttons

`bot.ts` becomes `createBotService({ commands, apiRoot })`, following the code conventions. Its tests start a local HTTP server that plays Telegram, pass its address as `apiRoot` and feed updates in with `handleUpdate`. The server also answers `getMe`, which `handleUpdate` calls first. One button press goes through `handleWebhook`, because Telegraf then answers in the HTTP response, as in production. Nothing reaches Telegram.

## Alternatives rejected

- **A practice list inside each service:** today's flat list is easier to extend by hand, and a label is a smaller change.
- **One watch holding a list of services:** each service has its own end date and sent slots, so separate keys are simpler.
- **Migrating old watches:** they live for 3 days at most. Code for that would outlive its use.
- **`/termin skin` as typed text:** users would have to know the names.
- **Cooldown per service:** it would allow four times as many requests, which loosens a Doctolib limit.

## Risks

- **Riskiest step:** button handling, because `bot.ts` has no tests today. T1 adds them before any behaviour changes.
- **More Doctolib requests:** one scheduled run can now search four services instead of one. With 3 practices each, that is at most 24 requests, one at a time, and only for services someone watches. The limits in `AGENTS.md` stay as they are.
- **Missing practice IDs:** three services start without practices, so they show a Doctolib link (AC-4). Adding practices later only changes the config.
- **Doctolib links:** the three new ones are typed by hand (for example `https://www.doctolib.de/hautarzt/berlin`). Open each in a browser before merging, and check that public insurance is preselected, as in today's link.

## Changed files

- `src/config/preventive-services.ts`
- `src/config/practices.ts`
- `src/services/appointment.ts`
- `src/services/bot.ts`
- `src/services/commands.ts`
- `src/services/message.ts`
- `src/services/watch.ts`
- `src/jobs/processors/appointment-search.ts`
- `src/jobs/worker.ts`
- `src/middleware/webhook.ts`
- `src/index.ts`
- `src/services/__tests__/`
- `src/jobs/processors/__tests__/appointment-search.test.ts`
- `README.md`
- `AGENTS.md`

## Tasks

- [x] **T1 – Testable bot**: turn `bot.ts` into `createBotService`, without changing behaviour, and test commands, buttons and ignored group chats against a fake Telegram server · covers: — · test: `bot.test.ts`
- [x] **T2 – Search by service**: service config, `serviceId` on practices, `searchAppointments(serviceId)`. Callers pass COVID-19, so users see no change · covers: AC-2 · test: `appointment.test.ts`
- [x] **T3 – Choose a service in `/termin`**: replies with buttons, the service's name and link in messages, and an answer to unknown buttons. The existing watch buttons keep working · covers: AC-1, AC-2, AC-4, AC-5, AC-6, AC-12 · test: `commands.test.ts`, `message.test.ts`, `bot.test.ts`
- [x] **T4 – Watches per service**: new key, and the job searches each watched service once. `/watch` still passes COVID-19, and `/stop` calls `stopWatches` · covers: AC-8, AC-11 · test: `watch.test.ts`, `appointment-search.test.ts`, `commands.test.ts`
- [x] **T5 – Choose a service in `/watch`**: service buttons, "Keep looking", "Keep checking?" and "I'm done" for one service. Retires the old `watch`, `stop` and `done` buttons · covers: AC-3, AC-4, AC-7, AC-9, AC-10, AC-12 · test: `commands.test.ts`, `bot.test.ts`
- [x] **T6 – Docs**: `/start` text, README (commands, how the job searches, the limit across services, adding a practice) and the description in `AGENTS.md`; plan status → Done · covers: — · test: `commands.test.ts` (`/start`)

## Decisions

- Tests are written first but committed together with their code: the commit hook type-checks everything, so a test for a function that doesn't exist yet can't be committed alone.
- Choosing a service sends a new message and leaves the list in place, so that users can pick another one.
- "Keep checking?" has its own action, `again`, so that its buttons disappear once pressed, as today. A later tap can't end or reset the restarted watch.
- P01 can be merged before all practice IDs are collected, because AC-4 covers the gap. At least one real practice for a new service should be tried before the demo.

- A watch message lists every free slot and marks the new ones: whoever wants to book needs to know what is free now. The first version of AC-8 asked for new slots only; the owner changed it.

## Cut

Nothing yet. If P01 runs over its hour, the "Keep looking" button (AC-3) goes first: users can send `/watch` instead.
