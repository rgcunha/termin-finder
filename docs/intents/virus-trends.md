# Virus trends: COVID-19, flu and RSV in Berlin

- **Status:** Accepted
- **Owner:** Ruben Cunha
- **Timebox:** 4 hours
- **Profile:** lean
- **Changes:** V01 (docs/specs/005-virus-trends), V02
- **Size:** Epic: ROADMAP.md phase 2.1 Wastewater trends

## Problem

Termin Finder can find a free COVID-19 vaccination in Berlin, but users have to think of looking for one. It's hard to tell whether a virus is spreading: testing has mostly stopped, so case numbers say little.

Wastewater data still shows it. The Robert Koch Institute (RKI) measures SARS-CoV-2, influenza and RSV in the wastewater of many German treatment plants every week, and publishes the results as open data. Few people know where to find it, and few could read it as it's published.

This is item 3 under "Later" in [preventive-checkups.md](preventive-checkups.md): virus trends as an extra nudge for vaccinations. It also adds a second kind of integration to the demo: open public data next to Doctolib.

## Proposed outcome

A user of the Telegram bot sends `/trends` and sees, for COVID-19, flu and RSV, whether the virus load in Berlin's wastewater is rising, falling or steady. The message gives the week and names the RKI as the source, with a link.

Under each virus is a button such as "💉 Find a flu vaccination". It works as if the user had chosen that service in `/termin`:

- **COVID-19:** free slots with booking links, as today.
- **Flu and RSV:** a Doctolib search link, because no practices are collected for them yet. The reply says from what age public insurance covers the vaccination, with a link to the source.

Flu and RSV vaccinations also appear in the `/termin` service list, with the same reply. They aren't offered in `/watch`, which needs practices to check.

### Decided

- One button per virus, not one button that opens a list of vaccinations: the search sits next to the trend, one tap away.
- Flu is one line: rising when influenza A or B is rising. Users don't choose a vaccine by type.
- Coverage notes: RSV from 75, and from 60 for some people; flu from 60, and for some people below. COVID-19 needs no note. The exact rules are checked against STIKO and the G-BA when planning, and each keeps its source.

### Later

1. A short weekly trend message for users who ask for it.
2. Practices for flu and RSV vaccinations, so that their searches show free slots.

### Not planned

A risk score, forecasts, numbers or charts, and regions other than Berlin.

## Affected users and systems

- **Users:** the same adults in Berlin with public insurance who use the bot. `/trends` needs no answers or consent, and stores nothing about the user, so `/stop` has nothing more to delete.
- **Telegram bot:** a new command and its message, buttons into the search, and flu and RSV vaccinations as services in `/termin`.
- **RKI open data:** a new external source, the AMELAG wastewater data that the RKI publishes on GitHub.
- **Redis:** keeps the latest trends for 24 hours, so that users' requests don't each fetch the data.

## Constraints

- **No medical advice:** the bot reports what the data shows, with its source and week, and what insurance covers. It never says that someone should get vaccinated, is at risk or is protected. The search is offered as an option, in the same words as in `/termin`.
- **Data use:** the RKI data is under CC BY 4.0, so every trend message names the RKI as the source and links to it. Fetch it at most once a day: it changes weekly.
- **Tests** never reach GitHub or the RKI, just as they never reach Doctolib.
- **Doctolib:** unchanged. `/trends` itself doesn't search Doctolib; only the COVID-19 button does, through `/termin` with its existing limits.
- **Stack:** within the bot and Redis. The health profile service isn't involved, because no user data is stored.

## Open questions

For the plan, once the data's actual columns have been checked:

1. **Which numbers make "Berlin"?** The data is per treatment plant. Combine Berlin's plants if the file allows it; otherwise use the largest, or fall back to the national curve and say so in the message.
2. **What counts as rising?** The RKI's own trend label if the file has one; otherwise the last two weeks compared with a threshold, written down with its reason.
3. **How old may data be?** A virus whose last value is more than 3 weeks old shows "no recent data" instead of a trend.
