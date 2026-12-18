# 004 – Reminders: Plan

- **Status:** Done
- **Intent:** docs/intents/preventive-checkups.md
- **Roadmap:** P04
- **Timebox:** the intent's half day is used up by P01 to P03. P04 was "first to drop"; the owner chose to build it for the demo. Six tasks in two languages: about 2–2½ hours, including review. If time runs out, Cut says what goes first

## Acceptance criteria

"Check-up", "answers" and "the service" mean what they mean in P03. A reminder is a user's request for one message when one check-up is covered again. "Due" means the service reports that check-up as covered now for that user.

- AC-1: THE overview SHALL show a 🔔 button to be reminded for each check-up covered again from a later year or half-year that has no reminder, and a 🔕 button to cancel it for each check-up that has one, whatever its coverage. It SHALL offer 🔔 neither for a check-up covered now nor for one "covered from age …".
- AC-2: WHEN a user presses 🔔 THE bot SHALL store a reminder for that check-up, if it is still covered again from a later date, and update the overview in place. WHEN they press 🔕 THE bot SHALL delete the reminder and update the overview in place.
- AC-3: THE service SHALL store and delete a user's reminders (`PUT` and `DELETE /profiles/{userId}/reminders/{checkupId}`) and return them with the profile. `PUT` SHALL answer 404 when the user has no profile. Both SHALL answer 400 for an unknown check-up, and give the same result when repeated. `DELETE` SHALL answer 204 also when there was no reminder or no profile.
- AC-4: WHEN a profile is replaced (new answers, "I've been") THE service SHALL keep its reminders. WHEN a profile is deleted THE service SHALL delete its reminders.
- AC-5: WHEN asked for due reminders THE service SHALL return the user ID and check-up of every reminder whose check-up is covered now, using today's date in Berlin, and no others.
- AC-6: Every day at 10:00 Berlin time THE worker SHALL send each due reminder once: it names the check-up, says public insurance covers it again, offers a search button that works as in `/termin`, and mentions `/checkups`. It SHALL then delete the reminder.
- AC-7: WHEN Telegram refuses a reminder because the user blocked the bot or the chat no longer exists THE worker SHALL delete the reminder. WHEN sending fails for another reason THE worker SHALL keep it for the next day, and go on with the others. WHEN the service can't be reached THE job SHALL fail and run again the next day. Log entries SHALL contain neither user IDs nor check-ups.
- AC-8: WHEN a user presses a reminder button with data the bot didn't create THE bot SHALL say it no longer works. WHEN no answers are stored any more (after `/stop`) THE bot SHALL ask for consent instead.
- AC-9: WHEN `HEALTH_PROFILE_TODAY` is set THE service SHALL use that date as today and log a warning at startup; an invalid date SHALL stop it from starting. `bun run reminders` SHALL send the due reminders once, outside the schedule.
- AC-10: THE service SHALL NOT write user IDs or reminders to its logs, including for the new routes and rejected requests.

## UI states

Telegram messages only. `[ ]` is a button, one per row. The example is a user aged 35–59 who has just recorded a dentist check-up on 18 December 2026.

| State        | Message                                                                                                                                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview     | 🩺 What public insurance covers for you, age 35–59:<br>• Skin cancer screening: covered now<br>• General check-up: covered now<br>• Dentist check-up: covered again from January 2027<br>Sources…<br>`[🔎 Find a skin cancer screening]` `[✅ I've had my skin cancer screening]` … `[🔔 Remind me when the dentist check-up is covered]` `[Change answers]` |
| Reminder set | (edits) The same overview with "• Dentist check-up: covered again from January 2027 🔔" and `[🔕 No reminder for the dentist check-up]`                                                                                                                                                                                                                      |
| Reminder     | 🔔 Dentist check-up: public insurance covers it again. /checkups shows all your check-ups. `[🔎 Find a dentist check-up]`                                                                                                                                                                                                                                    |
| Old button   | This button no longer works. Send /termin, /watch or /checkups. (as in P03)                                                                                                                                                                                                                                                                                  |

- The reminder buttons come after the search and "I've been" buttons and before `[Change answers]`.
- A reminder can't be set for "covered from age 35": the bot doesn't know the user's birthday. If changed answers turn a reminded check-up into "covered from age 35", its 🔕 stays, so the user can still cancel it.
- A 🔔 pressed on an old overview for a check-up that is covered by now stores nothing and shows the current overview.
- After the reminder is sent, `/checkups` shows the check-up as covered now, without a 🔔. Between midnight and 10:00 on the due day the overview already says "covered now" with a 🔕; that's accepted.

## Approach

Reminders are health data that live for years, so they go into the service's Postgres next to the profile, not into Redis (the intent keeps Redis for short-lived data). They get their own table outside the profile aggregate: saving a profile never touches them, and the foreign key deletes them with the profile. The service owns the rule of when a reminder is due, because it alone knows the coverage rules: a daily job in the worker asks it for due reminders, sends each one, then deletes it. For the demo, the service can be started with a chosen date, and a command runs the job at once.

## Technical design

### Health profile service

```sql
-- V2__create_reminder.sql
create table reminder (
  profile_id bigint not null references health_profile on delete cascade,
  checkup_id text not null, -- the Kotlin constant, such as 'DENTIST', as in last_checkup
  primary key (profile_id, checkup_id)
);
```

- **Not part of the aggregate.** `HealthProfile` doesn't change. Spring Data JDBC rewrites the mapped `last_checkup` rows when a profile is saved, but never a table it doesn't map, so `PUT` keeps reminders without any code (AC-4). Each change to reminders is a single SQL statement, so the `remind` press, "I've been" and the job can't undo each other's changes.
- **`ReminderRepository`** uses Spring's `JdbcClient`:
  - `findCheckupIds(profileId)`
  - `add(profileId, checkupId)`: `insert … on conflict do nothing`
  - `delete(profileId, checkupId)`
  - `findUserIdsWithReminders()`: one join with `health_profile`
- **`ProfileService`** gains `addReminder`, `deleteReminder` and `getDueReminders`. The last one loads the profile of each user who has reminders, works out their coverage with `CoverageService`, and keeps the reminders whose check-up is covered now. One query per user with reminders is fine for a demo; a single query replaces it when that changes.
- **The profile `GET`** also returns `"reminders": ["dentist"]`. `ProfileDTO` gains `reminders: Set<CheckupId> = emptySet()`, which `PUT` ignores. That saves a route and a request for the overview, which already reads the profile.
- **Check-up IDs in paths:** the controller takes the text and converts it with `toCheckupId()`, which matches the lower-case value as JSON does and throws `UnknownCheckup` (400) otherwise. So `/reminders/dentist` works and `/reminders/DENTIST` is a 400.
- **A chosen date:** `application.properties` maps `health-profile.today=${HEALTH_PROFILE_TODAY:}`. `AppConfig.clock()` takes it with `@Value`. When it's set, it returns `Clock.fixed` at 12:00 Berlin time on that date and logs "Today's date is fixed at …". Otherwise it returns the system clock, as today. An invalid date throws at startup.

| Route                                             | Body | Answers                                                     |
| ------------------------------------------------- | ---- | ----------------------------------------------------------- |
| `GET /profiles/{userId}`                          | —    | as in P02, now with `reminders`                             |
| `PUT /profiles/{userId}/reminders/{checkupId}`    | —    | 204, 400, 404                                               |
| `DELETE /profiles/{userId}/reminders/{checkupId}` | —    | 204, also without a reminder or a profile; 400              |
| `GET /reminders/due`                              | —    | 200 with `[{ "userId": "424242", "checkupId": "dentist" }]` |

A new `RemindersController` holds the last three. `ProfilesController` changes only to add the reminders to the profile `GET`. `/reminders/due` answers with user IDs, so it needs the password like every other route.

### Bot

- **Before the feature (T1), as a `refactor:` commit:**
  - The check-up buttons move from `bot.ts` (199 lines) to `src/services/checkup-buttons.ts`: `addCheckupButtons({ bot, checkups, getChatId })`. It's called before the catch-all `bot.on("callback_query", rejectButton)`, which the existing old-button tests check.
  - Building the overview moves from `checkups.ts` (187 lines) to `src/services/checkup-overview.ts`: `toOverviewReply(profile, coverages)` and its buttons.
- **`src/clients/health-profile.ts`:** `Profile` gains `reminders?: CheckupId[]`, and the client gains `addReminder`, `delReminder` and `getDueReminders`.
- **`checkups.ts`** gains `remind` and `unremind`. Both read the profile first and show the consent message when there's none (AC-8). `remind` stores the reminder only when the check-up's coverage has `coveredFrom` (AC-2). Both return the updated overview, which the bot shows in place.
- **Buttons:** `remind:<checkupId>` and `unremind:<checkupId>`, checked with `isCheckupId`.
- **`bot.ts`** gains `sendReminder(chatId, checkupId)` for the worker.
- **`message.ts`:** `formatCoverages` takes the reminders and adds 🔔 to their lines.

### Reminder job

```mermaid
sequenceDiagram
  participant Job as Reminder job (10:00 Berlin)
  participant Client as health profile client
  participant Service as Health profile service
  participant Bot
  Job->>Client: getDueReminders()
  Client->>Service: GET /reminders/due
  Service-->>Job: [{ userId, checkupId }]
  loop each due reminder, one at a time
    Job->>Bot: sendReminder(userId, checkupId)
    Job->>Client: delReminder(userId, checkupId)
  end
```

- **`src/jobs/processors/reminders.ts`:** `createRemindersProcessor({ healthProfileClient, sendReminder })`, following the appointment search processor.
  - It handles each reminder in its own `try`.
  - After a successful send, it deletes the reminder.
  - It also deletes the reminder on a `TelegramError` with code 403 (the bot was blocked) or 400 (the chat doesn't exist).
  - Any other error is logged with its message only, the reminder stays for the next day, and the job goes on.
  - If the delete fails after a send, that's logged too, and the user may get the same reminder the next day (see Risks).
  - When `getDueReminders` fails, the job fails, as Bull jobs do, and runs again the next day.
- **`worker.ts`** adds a separate queue, `reminders`, scheduled with `{ cron: "0 10 * * *", tz: TIME_ZONE }`.
- **`src/jobs/send-reminders.ts`** runs the processor once. It lives in `src/` so that it's in the Docker image. `package.json` gets `"reminders": "bun src/jobs/send-reminders.ts"`.
- **`.harness.json`:** the first approval gate also matches `reminders` and `send-reminders`, because the script messages real users.
- **`compose.yaml`:**
  - `worker` gets `HEALTH_PROFILE_URL: http://health-profile-service:3002`. It doesn't wait for the service, so that watches keep running without it.
  - `health-profile-service` gets `HEALTH_PROFILE_TODAY: ${HEALTH_PROFILE_TODAY:-}`.

### Demo

1. Answer the questions, then press "✅ I've had my dentist check-up" and 🔔 on it.
2. Add `HEALTH_PROFILE_TODAY=2027-01-04` to `.env` and run `docker compose up -d health-profile-service`, which recreates only that container. Don't press check-up buttons while the date is fixed: the bot still uses the real date.
3. Run `docker compose run --rm worker bun run reminders`. The reminder arrives.
4. Remove the line from `.env` and run `docker compose up -d health-profile-service` again.

## Alternatives rejected

- **Reminders in Redis:** they live for years and reveal when someone last had a check-up. The intent keeps Redis for short-lived data, and `/stop` would have to clean a second store.
- **Reminders inside the profile aggregate:** every save would rewrite them, so `PUT` would have to copy them over. The `remind` press, "I've been" and the job's delete would each read and write the whole profile, and could undo each other's changes.
- **Due dates worked out in the bot:** the bot would need the coverage rules, which only the service knows (ADR 0002).
- **A reminder flag in the coverage response:** it would mix stored facts with the rules' output, which P02 keeps apart.
- **A separate `GET` for reminders:** one more route and request for data the overview reads with the profile anyway.
- **Reminders for "covered from age 35":** needs a birthday, which the intent doesn't want stored.
- **Dropping reminders that changed answers make pointless:** more logic in `PUT` for a rare case. A visible 🔕 lets the user decide.
- **Moving the service's clock with a request:** a route that changes today's date would be one more thing to protect.

## Risks

- **Riskiest step:** the Kotlin side: a second table, `JdbcClient` and the path converter, which P02 didn't need. T2 tests the routes through HTTP against Postgres in Testcontainers before the bot uses them.
- **A fixed date left on:** the service would report wrong coverage to everyone. The startup warning makes it visible, the variable isn't in `.env.example`, and the demo steps remove it again.
- **A reminder sent twice:** if deleting fails after sending, the user gets it again the next day. Accepted: it says the same thing.
- **Health data in logs:** the job handles user IDs and check-ups. It logs counts and error messages only, and a test checks the log output. `LogPrivacyIntTest` covers the new routes, including a 400.
- **Timebox:** two languages and six tasks. If time runs out, Cut says what goes first.

## Changed files

- `health-profile-service/src/main/resources/db/migration/V2__create_reminder.sql`
- `health-profile-service/src/main/resources/application.properties`
- `health-profile-service/src/main/kotlin/healthprofile/`
- `health-profile-service/src/test/kotlin/healthprofile/`
- `compose.yaml`
- `.harness.json`
- `src/clients/health-profile.ts`
- `src/clients/__tests__/health-profile.test.ts`
- `src/clients/__tests__/fake-health-profile.ts`
- `src/services/checkups.ts`
- `src/services/checkup-buttons.ts`
- `src/services/checkup-overview.ts`
- `src/services/telegram-reply.ts`
- `src/services/message.ts`
- `src/services/bot.ts`
- `src/services/__tests__/`
- `src/jobs/processors/reminders.ts`
- `src/jobs/processors/__tests__/reminders.test.ts`
- `src/jobs/send-reminders.ts`
- `src/jobs/worker.ts`
- `src/jobs/schedules.ts`
- `src/jobs/__tests__/schedules.test.ts`
- `package.json`
- `README.md`
- `docs/intents/preventive-checkups.md`

## Tasks

- [x] **T1 – Room for the feature** (`refactor:`): check-up buttons to `checkup-buttons.ts`, the overview to `checkup-overview.ts`, no behaviour change · covers: — · test: the existing `bot.test.ts` and `checkups.test.ts` pass unchanged, including the old-button cases
- [x] **T2 – Reminders in the service**: migration, `ReminderRepository`, the converter, `RemindersController`, `reminders` in the profile `GET`, the due list · covers: AC-3, AC-4, AC-5, AC-10 · test: `RemindersControllerIntTest` (store, delete, twice, 404, 400 for `DENTIST` and `flu`, the profile `GET` lists them, a profile `PUT` keeps them, a profile `DELETE` removes them, due only when covered now with a fixed clock), `LogPrivacyIntTest` (the new routes and a 400)
- [x] **T3 – A chosen date**: `HEALTH_PROFILE_TODAY` in `application.properties`, `AppConfig` and `compose.yaml` · covers: AC-9 · test: `FixedDateIntTest` (`@SpringBootTest(properties = …)`: coverage as on the chosen date, the warning in the log; an invalid date makes the `clock` bean throw, which stops startup; the warning and the invalid date are tested on `AppConfig` directly, because the context logs at startup, before a test's output capture)
- [x] **T4 – Reminder buttons**: the client's three functions and `reminders` in `Profile`, the overview's buttons and 🔔, `remind` and `unremind` · covers: AC-1, AC-2, AC-8 · test: `health-profile.test.ts`, `message.test.ts`, `checkups.test.ts` (🔔 only for "covered again from"; 🔕 for any reminder; a stale 🔔 stores nothing; set and delete; after `/stop` → consent), `bot.test.ts` (`remind:` edits the message; `remind:covid` and `unremind:toString` get the old-button reply)
- [x] **T5 – Reminder job**: the processor, `sendReminder`, the queue and schedule, `send-reminders.ts`, the script, the approval gate, `HEALTH_PROFILE_URL` for the worker · covers: AC-6, AC-7, AC-9 · test: `reminders.test.ts` (sent, then deleted; blocked (403) or no chat (400) → deleted; another failure → kept, and the next one still sent; delete fails after a send → logged, the job goes on; service down → the job fails; log output without IDs), `bot.test.ts` (`sendReminder` text and button)
- [x] **T6 – Docs and demo**: README (reminders, the job, `bun run reminders`, the demo steps, `HEALTH_PROFILE_TODAY`); plan status → Done. 👤 Then the owner runs the demo steps in Telegram · covers: — · test: —

## Decisions

- `getChatId` moved to `telegram-reply.ts`, which both `bot.ts` and `checkup-buttons.ts` use. The consent message moved to `checkup-overview.ts` along with the overview.
- Tests and code are committed together, as in P01 to P03: the pre-commit hook runs `tsc`, which rejects a test for a module that doesn't exist yet.

- A `Converter<String, CheckupId>` registered with Spring MVC wasn't used for the path: Spring's own name matching still accepted `DENTIST`. Converting in the controller is explicit and tested.

- After saving answers, the overview uses the profile that the `PUT` returns: new answers carry no reminders, and the service keeps them, so only the stored profile shows them.
- `remind` loads the profile and the coverage together, stores a reminder only when there's a `coveredFrom`, and shows the overview with the new reminder without reading it back.

- The approval gate matches `run reminders`, not the bare word: `reminders` alone would also catch `bun run test …/reminders.test.ts`.
- The job logs a `TelegramError` or `HealthProfileError` message, and only the type of any other error, because a network error from Telegraf can hold the bot's token in its URL.
- `send-reminders.ts` wasn't run outside Docker: the approval gate holds it, because with a real `.env` it messages users. The demo in T6 runs it.

- `unremind` deletes first and then shows the overview, which is the consent message when there's no profile: deleting without a profile changes nothing, so it needs no check beforehand.
- The job deletes a due reminder for a check-up this version of the bot doesn't know, instead of failing on it every morning (found in code review).
- The schedules moved to `src/jobs/schedules.ts`, so that a test can check the 10:00 Berlin time without starting the worker.
- The service loads a profile once for its reminders and its coverage, and the profile `PUT` answers with the stored reminders too.
- The 👤 demo run in Telegram (T6) is the owner's, because it messages real users. It was still to do when T6 was committed.

## Cut

If time runs out, in this order:

- 🔔 in the overview's lines: the 🔕 button already shows that a reminder is set.
- The startup warning for a fixed date: the demo steps remove it anyway.
