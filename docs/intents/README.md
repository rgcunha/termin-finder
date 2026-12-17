# Intents

One file per idea: `docs/intents/<slug>.md`. An intent says **why** a piece of work exists, in the words of whoever had the idea. It's written by hand or drafted with `/js-harness:intent`, and someone accepts it before any spec or plan starts. A small intent leads to one change; a big one (an Epic) is split into stubs in `ROADMAP.md`. The project's founding idea is its first intent.

Sections (the template is the js-harness plugin's `skills/intent/templates/intent.md`; a copy in `.harness/templates/intent.md` replaces it):

```markdown
# <Intent title>

- **Status:** Draft            <!-- Draft | Accepted | Done -->
- **Owner:** <name>
- **Timebox:**                 <!-- optional, e.g. 1 hour, 3 days -->
- **Changes:**                 <!-- spec folders or roadmap keys, filled in as they're created -->

## Problem

## Proposed outcome

## Affected users and systems

## Constraints                  <!-- including the stack, for a new project -->

## Open questions
```

No solutions here: those belong in the spec (what) and the plan (how).
