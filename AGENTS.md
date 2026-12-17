# Termin Finder

A Telegram bot that finds free appointments for preventive check-ups and COVID-19 vaccinations in Berlin on Doctolib, for people with public insurance. It shows slots and booking links; it never books. Setup, configuration and bot commands are in `README.md`.

## Stack

- Runtime, package manager and tests: Bun (`bun test`), TypeScript for type checking only, no build step
- Web app: Express + Telegraf (webhook) · Jobs worker: Bull on Redis
- Lint + format: Biome
- Health profile service (`health-profile-service/`): Kotlin, Spring Boot, Postgres, its own Gradle build. Java comes from mise. Lint and format: kotlinter. Tests use Testcontainers, so they need Docker

Commands live in `.harness.json` (`commands`) and are the single source of truth for local checks and CI. Run them from there; don't invent new ones. Run tests with `bun run test`, never bare `bun test`: only the script loads `.env.test`, which keeps tests away from Doctolib.

The stop gate doesn't treat `.kt` files as code, so after changing the health profile service run `formatService`, then `checkService`, before you commit. The pre-commit hook only lints the service, because its tests need Docker.

## How we work here

This project uses the **lean** workflow (`.harness.json` → `profile: "lean"`): every change goes from an intent straight to a plan, with one approval before code. Work comes in four types. Every PR title is a Conventional Commit:

- **Epic** (too big for one PR): split the intent into stubs in `ROADMAP.md`, each with a profile (below).
- **Feature** (`feat:`): intent → plan → build, in one PR.
- **Bug** (`fix:`): a failing test that reproduces it, then the fix. No plan.
- **Chore** (`docs:`, `refactor:`, `chore:`, …, no behaviour change): branch and PR only.

Each stub in `ROADMAP.md` (and each intent) has a profile, the amount of process it needs. Use the lightest profile that still makes the change verifiable; risk sets a floor (a stub that changes how a policy rule is met is at least `full`, and only a human lowers a profile):

- `full`: intent → spec → plan → build. Behaviour people must agree on first: UI, product rules, compliance.
- `lean`: intent → plan → build. Only the _how_ is open: tooling, platform layers, internal pipelines.
- `none`: no change folder. No behaviour change: an ADR or spike result, configuration, documents, upstream work. The commit that finishes it ends with the trailer `Roadmap: <KEY>`, which marks the stub done once it reaches the default branch.

👤 marks a step only a human can take, so the agent stops and waits.

```mermaid
stateDiagram-v2
  state "intent<br/>docs/intents/slug.md" as intent
  state "plan<br/>plan.md: ACs · design · tasks" as plan
  state "build<br/>one commit per task" as build
  state "done check<br/>gates · simplify · code review" as checking
  state "done<br/>merged" as done

  [*] --> intent: write the idea down
  intent --> plan: 👤 accept the intent
  plan --> plan: scope check against the timebox, plan critique
  plan --> build: 👤 approve plan.md
  build --> build: next task, test first
  build --> checking: review against the plan, then Definition of Done
  checking --> build: something failed
  checking --> done: PR, CI, 👤 merge
  done --> [*]
```

1. **Intent.** Write `docs/intents/<slug>.md` (problem, outcome, users and systems, constraints, open questions; see `docs/intents/README.md`) and get it accepted.
2. **Plan.** Write `docs/specs/<NNN>-<slug>/plan.md`: acceptance criteria, UI states and mockups if there's UI, approach, technical design, rejected alternatives, risks, changed files, and ordered tasks each with its proving test. If the intent has a timebox, cut scope to fit before writing it. Get it approved.
3. **Implement** task by task on the change's branch: failing test first, then code, then the `stopGate` commands green, then one Conventional Commit per task. When the build departs from the plan, update `plan.md` in the same commit.
4. **Definition of done.** Every command in `doneGates` passes, the diff has had a simplification pass and a code review, every acceptance criterion has a test. Then open the PR.

Bugs and chores skip steps 1–2 but still go through a branch and PR. Never commit to `main`, never bypass git hooks, never edit the paths listed in `protectedPaths`.

## Project conventions

- **Read `docs/code-conventions.md` before writing code**: factory functions, short functions, no `else` or `switch`, and `let` or `push` only where they read better. Tests pass fakes to the factory; no module mocking. Kotlin has its own short section there.
- The health profile service never writes user IDs or profile data to its logs, and its exception messages never contain them.
- Tests sit in `__tests__/` next to the code and never reach Doctolib, Telegram or a real Redis (use `src/clients/__tests__/fake-redis.ts`).
- Redis keys start with `termin-finder:`. `/stop` must delete everything stored about the user.
- Schedules and dates shown to users are in Berlin time (`TIME_ZONE`); stored dates are UTC ISO strings.
- In services, clients and jobs, log with `logger` from `src/services/logger.ts`, not `console`.

**Doctolib limits** (reasons in `README.md`). Don't loosen these without asking:

- Every search traces back to a user's request. Ask one practice at a time, with at most two requests each.
- `/termin` is limited to once a minute per user; watches check 3 times a day for 3 days.
- After a 403 or 429, pause all searches for 24 hours. Never disguise the `termin-finder-bot` user agent.

**Running the app** with a real `.env` repoints the Telegram webhook and can message users, so ask first.

## Repeated mistakes

<!-- A mistake an agent made twice gets one line here, with what to do instead. -->

## Where things are

- Code map: "Project structure" in `README.md`
- Planning: intents in `docs/intents/` (why) → `ROADMAP.md` for Epics → `docs/specs/<NNN>-<slug>/plan.md` (how)
- ADRs: `docs/adr/` · Cross-cutting diagrams (Mermaid): `docs/diagrams/`
- Template overrides (optional): `.harness/templates/`
