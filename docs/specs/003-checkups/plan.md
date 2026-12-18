# 003 – /checkups: Plan

- **Status:** Done
- **Intent:** docs/intents/preventive-checkups.md
- **Roadmap:** P03
- **Timebox:** part of the intent's half day for P01 to P04. P03 gets about 1½ hours, including review. If time runs out, the items under Cut go first

## Acceptance criteria

"Check-up" means `skin`, `checkup` or `dentist`. "Answers" means a user's age group and when they last had each check-up: the profile that the health profile service (P02) stores. "The service" is that service. The bot uses the chat ID of the private chat as the user ID.

- AC-1: WHEN a user without stored answers sends `/checkups` THE bot SHALL say what it will store, why, that it keeps it until `/stop`, that this is a test version not to use with real data, and ask for consent with `[I agree]` and `[No thanks]`. It SHALL store nothing.
- AC-2: WHEN the user presses `[No thanks]` THE bot SHALL store nothing and say that `/termin` works without answers.
- AC-3: WHEN the user presses `[I agree]` THE bot SHALL ask for the age group, then when they last had each of the three check-ups, one question at a time in the same message. Each check-up question SHALL offer an answer for "never or don't remember". THE bot SHALL store nothing before the last answer.
- AC-4: WHEN the user gives the last answer THE bot SHALL store the answers in the service and show the overview in place of the question.
- AC-5: WHEN a user with stored answers sends `/checkups` THE bot SHALL show the overview: the age group the answers are for and, for each check-up, "covered now", "covered again from <year>" or "from <month year>", or "covered from age <n>", with the official source and the date it was last checked. It SHALL NOT say that someone needs a check-up, is at risk or is overdue.
- AC-6: THE overview SHALL have, for each check-up covered now, a button that searches it exactly as `/termin` does (same cooldown and limits), and an "I've been" button; and one `[Change answers]` button.
- AC-7: WHEN a user presses "I've been" THE bot SHALL record that check-up in the current year (the current half-year for the dentist) in Berlin time, keep the other answers, and show the updated overview.
- AC-8: WHEN a user presses `[Change answers]` THE bot SHALL ask the questions again without asking for consent, and replace the stored answers only after the last answer. WHEN no answers are stored any more (after `/stop`) THE bot SHALL ask for consent instead.
- AC-9: WHEN a user sends `/stop` THE bot SHALL also delete their answers. WHEN the service can't be reached THE bot SHALL still end the watches and say that the answers weren't deleted and to send `/stop` again later.
- AC-10: WHEN the service can't be reached or fails THE bot SHALL say so and suggest trying later, and its log entry SHALL contain neither the user ID nor any answer.
- AC-11: WHEN a user presses a checkup button with data the bot didn't create (an unknown age group, a malformed date, a year outside the last five or in the future, a dentist half-year other than the current one or the one before, an unknown check-up) THE bot SHALL say that the button no longer works, without calling the service.
- AC-12: `/start` SHALL list `/checkups`.

## UI states

Telegram messages only, so there are no HTML mockups. `[ ]` is a button, one per row. "Edits" means the bot replaces the message the button was in, so that its old buttons can't be pressed again. Examples are for 18 December 2026.

| State              | Message                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consent            | 🩺 I can show which check-ups public insurance covers for you, and from when. For that I store your age group and the year you last had each check-up, until you send /stop. This is a test version: please don't enter real health data. `[I agree]` `[No thanks]`                                                                                                     |
| No thanks          | (edits) OK, I haven't stored anything. /termin works without answers.                                                                                                                                                                                                                                                                                                   |
| Age group          | (edits) How old are you? `[18–34]` `[35–59]` `[60–74]` `[75 or older]`                                                                                                                                                                                                                                                                                                  |
| Skin, general      | (edits) When did you last have a skin cancer screening? `[2026]` `[2025]` `[2024]` `[Earlier]` `[Never or don't remember]`. The same for the general check-up                                                                                                                                                                                                           |
| Dentist            | (edits) Have you had a dentist check-up since 1 July 2026? `[Yes]` `[No or don't remember]`                                                                                                                                                                                                                                                                             |
| Overview           | 🩺 What public insurance covers for you, age 35–59:<br>• Skin cancer screening: covered again from 2027<br>• General check-up: covered now<br>• Dentist check-up: covered again from January 2027<br>Sources: one line per check-up with its link and the date it was checked.<br>`[🔎 Find a general check-up]` `[✅ I've had my general check-up]` `[Change answers]` |
| Service down       | I can't reach your check-up answers right now. Please try again later.                                                                                                                                                                                                                                                                                                  |
| Stop, answers ok   | Stopped. I no longer check for you, and your data is deleted. (as today)                                                                                                                                                                                                                                                                                                |
| Stop, service down | I've stopped checking for you, but I couldn't delete your check-up answers. Please send /stop again later.                                                                                                                                                                                                                                                              |
| Old button         | This button no longer works. Send /termin, /watch or /checkups.                                                                                                                                                                                                                                                                                                         |

- The overview edits the last question's message; `/checkups` and "I've been" send it as a new message, without removing the old overview's buttons.
- A search button replies as `/termin` does, in a new message.
- "I've been" and "Change answers" first read the profile. When there is none any more (after `/stop`, from an old overview), they show the consent message instead, so nothing is stored without consent.
- "Earlier" is sent as the year three years back (2023 here). For every rule in P02 that gives the same answer as any earlier year: covered now for 35 and over, and "once" used up for 18–34.
- "Never or don't remember" leaves the date out, which the service reports as covered now (P02's decision). The label makes that visible to the user, so the overview adds nothing.
- The dentist question asks only about the current half-year: an earlier one makes no difference, because it's covered once per half-year.

## Approach

A new client talks to the service, and a new `checkups` module holds the logic of the command and its buttons, returning `Reply` objects like `commands.ts`, so it's tested without Telegram. The answers given so far travel in the buttons' callback data (`ans:35-59.2025.-`), so nothing is stored until the last answer and there's no half-finished questionnaire to expire or delete. The overview's search button reuses the existing `termin:<id>` action, so the search goes through the same cooldown and Doctolib limits. `/stop` deletes the profile after ending the watches.

## Technical design

### Health profile client

`src/clients/health-profile.ts`, following the Doctolib client: the only place that knows the service's URLs. Axios with Basic auth (`termin-finder` and `HEALTH_PROFILE_PASSWORD`), base URL from `HEALTH_PROFILE_URL`, a 5-second timeout. Unlike the Doctolib client, the factory takes a deps object, because it needs the password too.

```ts
export type AgeGroup = "18-34" | "35-59" | "60-74" | "75+";
export type CheckupId = Exclude<ServiceId, "covid">; // "skin" | "checkup" | "dentist"
export type Period = string; // "2025" or "2026-H2"
export type Profile = {
  ageGroup: AgeGroup;
  lastCheckups: Partial<Record<CheckupId, Period>>;
};
export type Coverage = {
  checkupId: CheckupId;
  coveredNow: boolean;
  coveredFrom: Period | null;
  coveredFromAge: number | null;
  sourceUrl: string;
  sourceCheckedOn: string; // "2026-12-17"
};

export type HealthProfileClientDeps = { baseUrl?: string; password?: string }; // defaults from the env

export interface IClient {
  getProfile(userId: string): Promise<Profile | null>; // null on 404
  updateProfile(userId: string, profile: Profile): Promise<void>; // PUT
  delProfile(userId: string): Promise<void>;
  getCoverages(userId: string): Promise<Coverage[] | null>; // null on 404
}

export class HealthProfileError extends Error {} // "Health profile service failed with status 500", or "… unreachable"
```

Any answer other than 2xx or the expected 404 throws `HealthProfileError`. Its message names the method and status only: an axios error carries the URL, which contains the user ID, so it is never logged or rethrown as is.

`CheckupId` lives with the check-up config: `src/config/preventive-services.ts` gains `export type CheckupId` and `checkupIds`, because ADR 0002 says the IDs exist in both languages and change together.

### Checkups module

`src/services/checkups.ts`, `createCheckups({ healthProfileClient, now })`:

```ts
export type Checkups = {
  showCheckups(chatId: string): Promise<Reply>; // /checkups: overview, or consent when there's no profile
  decline(): Promise<Reply>;
  askQuestions(): Promise<Reply>; // after "I agree"
  changeAnswers(chatId: string): Promise<Reply>; // questions, or consent when there's no profile
  parseAnswers(answersText: string): Answers | null; // the bot parses once, before it answers the press
  answer(chatId: string, answers: Answers): Promise<Reply>; // next question, or save and overview
  markDone(chatId: string, checkupId: CheckupId): Promise<Reply>; // "I've been"
  delAnswers(chatId: string): Promise<boolean>; // used by /stop; false when the answers are still stored
};
```

The overview needs the age group, which the coverage response doesn't carry, so `showCheckups` calls `getProfile` and `getCoverages` together with `Promise.all`; a 404 from either means no profile. After saving, the overview uses the profile just sent and asks only for the coverage. Every function catches `HealthProfileError` and logs `"Health profile service failed"` with the error's message; the reply functions then return the "Service down" reply, and `delAnswers` returns false. Which check-up counts in half-years is known only in `checkup-questions.ts`. Pure helpers go in `src/services/checkup-questions.ts`: parsing and checking the answers string, the next question with its buttons, the year and half-year options for `now` in Berlin. The overview text goes in `src/services/message.ts` as `formatCoverages(ageGroup, coverages)`. `commands.ts` ends the watches and calls `delAnswers` at the same time, and only words the reply.

### Buttons

| Action               | Does                                         | Reply |
| -------------------- | -------------------------------------------- | ----- |
| `checkups:agree`     | Ask the age group                            | edits |
| `checkups:decline`   | Say nothing is stored                        | edits |
| `checkups:change`    | Ask the age group again                      | edits |
| `ans:<answers>`      | Next question, or save and show the overview | edits |
| `been:<checkupId>`   | Record the check-up now, show the overview   | new   |
| `termin:<serviceId>` | Search, as today                             | new   |

`<answers>` is the age group followed by one entry per check-up in the order skin, checkup, dentist, separated by dots; `-` means no date: `35-59`, `35-59.2025`, `35-59.2025.-`, `35-59.2025.-.2026-H2`. The longest is 24 characters, within Telegram's 64-byte limit. It comes from outside, so `checkup-questions.ts` checks it fully (AC-11) before anything is sent; a bad one goes to the existing `rejectButton`. The service checks it again.

`bot.ts` gains `/checkups` and the new buttons. `BotServiceDeps` gains `checkups?: Checkups`, so that `bot.test.ts` passes a fake as it does for `commands`. `bot.ts` is already 169 lines, so `NO_PREVIEW`, `toKeyboard`, `reply` and a new `editReply(ctx, reply)` move to `src/services/telegram-reply.ts`. `onServiceButton` stays as it is.

- The new actions are registered before the catch-all `bot.on("callback_query", rejectButton)`, and a bad `ans:` or `been:` calls `next()`, as `onServiceButton` does.
- Every press is answered (`answerCbQuery`) before the service is called, as today.

**What the bot could have sent** (AC-11): an age group from the list; years from four years back to this year in Berlin, or `-`; for the dentist, the current half-year or the one before, or `-`. The extra year and the earlier half-year cover a question shown on the last day of a half-year and answered the next day.

```mermaid
sequenceDiagram
  actor User
  participant Bot as bot.ts
  participant Checkups as checkups.ts
  participant Client as health-profile client
  participant Service as Health profile service
  User->>Bot: /checkups
  Bot->>Checkups: showCheckups(chatId)
  Checkups->>Client: getProfile(chatId) and getCoverages(chatId)
  Client->>Service: GET /profiles/{id}, GET /profiles/{id}/coverage
  Service-->>Client: 404
  Checkups-->>Bot: consent, [I agree] [No thanks]
  User->>Bot: [I agree], then one answer per question
  Note over Bot,Checkups: the answers so far travel in the button data, nothing is stored
  User->>Bot: last answer, ans:35-59.2025.-.2026-H2
  Bot->>Checkups: answer(chatId, answers)
  Checkups->>Client: updateProfile, then getCoverages
  Client->>Service: PUT /profiles/{id}, then GET /profiles/{id}/coverage
  Checkups-->>Bot: overview, edits the question
```

"I've been" reads the profile, sets one date and sends it back, as P02 planned; when there's no profile any more (after `/stop` in another window), it shows the consent message.

### Configuration and Compose

- `HEALTH_PROFILE_URL` in `.env.example` (`http://localhost:3002`) and `.env.test` (`http://127.0.0.1:9`, a closed port, like `DOCTOLIB_API_URL`), so tests never reach a running service.
- `compose.yaml`: `app` gets `HEALTH_PROFILE_URL: http://health-profile-service:3002`. It already reads `HEALTH_PROFILE_PASSWORD` from `.env`. No `depends_on`: the bot starts without the service and says so when it's needed (AC-10). The worker doesn't need the service until P04.

## Alternatives rejected

- **Keeping unfinished answers in Redis:** a second place holding health data, which `/stop` must also clean and which needs an expiry. The button data holds at most 24 characters, and the answers are in the user's own chat anyway.
- **Storing after each answer:** stores a half profile that the service would have to accept, and stores data before the user has finished.
- **A consent record in the service:** P02 decided against it; the profile exists only after the user agreed and answered.
- **Asking for the birth year:** more than needed, and the service stores an age group (ADR 0002).
- **"I've been" for every check-up:** a check-up that isn't covered is one the user would pay for, which is outside the bot's purpose; fewer buttons.
- **Skipping the skin question for 18–34:** saves one tap but makes the question order depend on the age, which complicates the answers string. It stays.

## Risks

- **Riskiest step:** the contract with the Kotlin service, which no automated test spans, since the bot's tests never reach the service. T1 tests the client against a local fake that answers with the JSON from P02's plan, then checks it once by hand against the real service in a separate Compose project.
- **User IDs and answers in logs:** an axios error's message is safe, but its `config` holds the URL. The client wraps every error (AC-10), and a test captures the log output of a failing call and searches it for the ID. The request logger doesn't log bodies, so button data stays out of the logs.
- **Forged button data:** Telegram clients can send any callback data. `checkup-questions.ts` accepts only what the bot could have sent (AC-11).
- **New Year:** the year buttons and "I've been" use Berlin time. A test runs at 23:30 UTC on 31 December, when it's already the next year in Berlin.
- **`/stop` half done:** if the service is down, the watches end but the answers stay. The reply says so (AC-9), and the user can repeat `/stop`.
- **Last answer pressed twice:** for a first profile, P02 says two `PUT`s at once can make one fail with a 500, which would replace the overview just shown with "Service down". Accepted: `/checkups` shows the stored answers.
- **No practices yet:** skin, checkup and dentist have no practices in `src/config/practices.ts` (the intent's open question 1), so every 🔎 button replies with a Doctolib search link, as P01 does.
- **An open question after `/stop`:** a user who agreed, started the questions and then sent `/stop` can still press the last answer on that message, which stores the answers again. Accepted by the owner in the done check: the press is a deliberate act after the consent text in the same message, the overview appears at once, and `/stop` deletes it again. Closing it fully would need state kept after `/stop`.
- **Medical advice:** the wording sticks to "covered" and is fixed in tests (AC-5).

## Changed files

- `src/clients/health-profile.ts`
- `src/clients/__tests__/health-profile.test.ts`
- `src/clients/__tests__/fake-health-profile.ts`
- `src/config/preventive-services.ts`
- `src/services/checkups.ts`
- `src/services/checkup-questions.ts`
- `src/services/__tests__/checkups.test.ts`
- `src/services/__tests__/checkup-questions.test.ts`
- `src/services/message.ts`
- `src/services/__tests__/message.test.ts`
- `src/services/commands.ts`
- `src/services/__tests__/commands.test.ts`
- `src/services/bot.ts`
- `src/services/__tests__/bot.test.ts`
- `src/services/telegram-reply.ts`
- `.env.example`
- `.env.test`
- `compose.yaml`
- `README.md`
- `docs/intents/preventive-checkups.md`

## Tasks

- [x] **T1 – Client against the real service** (riskiest step): the client, `CheckupId`, `HEALTH_PROFILE_URL` in both env files and Compose. Then by hand: start only the service and its database in a throwaway Compose project (`-p health-profile-test`, throwaway password, as in P02 T5), `PUT` a profile with `curl`, and call the client's four functions against it from `bun -e`; remove that project's volume afterwards · covers: AC-10 · test: `health-profile.test.ts` against a local fake server that answers with P02's JSON (Basic auth sent, 404 → null, 500 and a closed port → `HealthProfileError` whose message contains no ID)
- [x] **T2 – `/checkups` and the overview**: `telegram-reply.ts`, `showCheckups` with the overview and a text-only consent message, `formatCoverages`, `/checkups` and the `checkups` dependency in the bot · covers: AC-5, AC-10 · test: `message.test.ts` (wording for each kind of coverage, the age group, sources), `checkups.test.ts` (overview, consent on 404, "Service down" and a log output without the ID), `bot.test.ts` (`/checkups` replies)
- [x] **T3 – Consent and questions**: consent buttons, the answers string and the questions, saving after the last answer, `editReply`, the new old-button text · covers: AC-1, AC-2, AC-3, AC-4, AC-11 · test: `checkup-questions.test.ts` (each step, "Earlier", invalid strings, a question made on 31 Dec and answered on 1 Jan, year options at 23:30 UTC on 31 Dec), `checkups.test.ts` (nothing stored until the last answer, then the overview), `bot.test.ts` (buttons edit the message, a forged `ans:` gets the old-button reply)
- [x] **T4 – Overview buttons**: search, "I've been" and "Change answers" · covers: AC-6, AC-7, AC-8 · test: `checkups.test.ts` (buttons only for check-ups covered now; "I've been" keeps the other dates and uses the half-year for the dentist; change asks without consent and keeps the old answers until the last; "I've been" and change after `/stop` → consent, nothing stored), `bot.test.ts` (`been:` sends a new message)
- [x] **T5 – `/stop`**: delete the answers after the watches, and the reply when that fails · covers: AC-9 · test: `commands.test.ts` (profile deleted; service down → watches ended and the "Stop, service down" reply)
- [x] **T6 – Docs**: `/start` text, README (commands, `HEALTH_PROFILE_URL`, structure), plan status → Done. 👤 Then try the whole flow in Telegram with `docker compose up --build`, which repoints the webhook, so only the owner starts it · covers: AC-12 · test: `commands.test.ts` (`/start` lists `/checkups`)

## Decisions

- Tests and code are committed together, as in P01 and P02: the pre-commit hook runs `tsc`, which rejects a test that imports a module that doesn't exist yet.
- T1's check against the real service: profile, coverage, replace, delete, a 400 and a 401 all came back as the client expects, and the service's log held no user ID.
- The profile ID is the private chat's ID, which equals the Telegram user ID. The bot only works in private chats.
- `/stop` asks the service to delete even when the user never answered; the service answers 204 either way.
- "I've been" records whichever check-up its button names, also one that a stale overview showed as covered. Checking the coverage first would cost a request for a case that harms no one.

- Each source line has its own checked date, because the rules can be checked on different days.
- `createCheckups` takes the `logger` as a dependency, so that a test can check what it logs.

- The 👤 run of the whole flow in Telegram (T6) is the owner's, because `docker compose up` repoints the live webhook. It was still to do when T6 was committed.

- The overview leaves out check-ups that the bot doesn't know, so a check-up added to the service first doesn't break `/checkups`.

## Cut

Only if time runs out, in this order:

- The by-hand Telegram run in T6: the tests and T1's check against the real service stay.
- "Earlier" as its own answer: "never or don't remember" and "earlier" would merge, which is wrong only for 18–34 users who had their one general check-up more than two years ago.
