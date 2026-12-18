# Preventive check-ups: what's covered, and where to book it

- **Status:** Accepted
- **Owner:** Ruben Cunha
- **Timebox:** half a day
- **Profile:** lean
- **Changes:** P01 (docs/specs/001-choose-service), P02 (docs/specs/002-health-profile-service), P03 (docs/specs/003-checkups), P04 (docs/specs/004-reminders), P05
- **Size:** Epic: ROADMAP.md phase 1.1 Check-ups

## Problem

Public health insurance in Germany covers regular check-ups, but each has its own minimum age and interval. People have to know the rules, remember when they last went, and then find a practice with a free appointment. It's easy to lose track, and a covered check-up goes unused.

Termin Finder solves only the last part, and only for COVID-19 vaccinations. It doesn't know what a user could book, or when.

The project also has a second purpose: to demonstrate the use of a wide range of technologies.

## Proposed outcome

A user of the Telegram bot can:

- see which check-ups public insurance covers for them now, and from when the others are covered again;
- go from a covered check-up to free appointments in Berlin, with booking links;
- choose from a list of preventive services in `/termin` and see free appointments for that one, without answering any questions first: skin cancer screening, general check-up, dentist or COVID-19 vaccination;
- say that they have had a check-up, so that the overview stays correct;
- ask to be reminded when a check-up is covered again;
- have the bot keep looking for one of these services for a few days, with `/watch` or straight from a search that found nothing;
- end all messages and delete everything stored about them.

Nobody gets a notification they didn't ask for.

The overview in the first version covers three check-ups, which are the same for everyone regardless of sex:

| Check-up              | Covered by public insurance               | Source                                                                                                |
| --------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Skin cancer screening | Every 2 years from 35                     | [G-BA directive, § 29](https://www.g-ba.de/downloads/62-492-4074/KFE-RL_2025-12-18_iK-2026-03-12.pdf) |
| General check-up      | Once from 18 to 34, every 3 years from 35 | [G-BA directive, § 2](https://www.g-ba.de/downloads/62-492-2383/GU-RL_2020-11-20_iK-2021-02-12.pdf)   |
| Dentist               | Once per half calendar year from 18       | [Federal Ministry of Health](https://www.bundesgesundheitsministerium.de/zahnvorsorgeuntersuchungen)  |

The first two count in calendar years: after a skin cancer screening in 2025, the next is covered from January 2027; after a general check-up in 2025, from January 2028. So the year of the last one is enough.

### Later, not in this version

In rough order:

1. Vaccinations with a simple age rule in the overview, starting with flu (yearly from 60). Until then, the COVID-19 vaccination is only in `/termin`.
2. Following up on a booked appointment: "Did you go?"
3. Virus trends from RKI wastewater data, as an extra nudge for vaccinations: now [virus-trends.md](virus-trends.md).
4. The Kotlin service as a general health profile that other apps can use too, each with its own access and the user's consent.
5. Health profiles in a FHIR-compatible format, starting with an export. [ADR 0002](../adr/0002-kotlin-health-profile-service.md) has a first mapping.

### Not planned

Booking for the user, private insurance, cities other than Berlin, other appointment platforms, a web interface, and check-ups that depend on illness, pregnancy or job.

## Affected users and systems

- **Users:** adults in Berlin with public insurance who use Telegram.
- **Telegram bot and jobs worker:** commands, messages, appointment search and scheduled jobs. Existing behaviour that changes: `/termin` and `/watch` cover only COVID-19 vaccinations today.
- **Data:** for the first time, the bot keeps data about a user for years: their age group (18–34, 35–59, 60–74 or 75+) and when they last had each check-up. An age group goes out of date as users get older, so they can see and change their answers at any time.
- **Doctolib:** searched for more appointment types, within today's limits. The practices are collected by hand.
- **Local setup and CI:** must run and test the new technology as well.

## Constraints

- **Stack:** keep Telegram with its webhook, the Node-style server (controllers, middleware, services), the workers and the scheduled jobs. Add a Kotlin service with Postgres for user data. Redis stays for queues, cooldowns and short-lived searches.
- **Time:** half a day, so scope is cut before quality. It runs locally with Docker Compose; hosting isn't needed.
- **Doctolib:** the limits in `AGENTS.md` stay as they are. Every search traces back to a user's request.
- **No medical advice:** the bot says what insurance covers, with a link to the official source. It never says that someone needs a check-up, is at risk or is overdue, and doesn't ask about symptoms or illnesses.
- **Privacy:** check-up dates are health data. Ask for consent before storing them, store only what's needed, keep them out of logs, and delete everything on `/stop`. Use test data only: real users would first need a privacy and legal review, including whether this counts as a medical device.
- **Rules can change:** G-BA is [reviewing the skin cancer screening and the general check-up](https://www.g-ba.de/presse/pressemitteilungen-meldungen/1357/), with a deadline at the end of 2027. Each rule keeps its source and the date it was last checked.

## Open questions

1. **Which practices?** Each check-up needs 1–2 Berlin practices on Doctolib, with IDs collected by hand. Who collects them, and when?
