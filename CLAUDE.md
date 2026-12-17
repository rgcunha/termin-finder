@AGENTS.md
@docs/code-conventions.md

## Claude Code

The **js-harness** plugin automates the workflow in `AGENTS.md`:

- `/js-harness:intent <idea>`: write down why, for the user to accept
- `/js-harness:plan <intent>`: plan.md (criteria, design, risks, tasks), approved in chat
- `/js-harness:implement <change>`: one task at a time, tests first
- `/js-harness:done`: Definition of Done check, then `/js-harness:open-pr`

Its hooks enforce formatting, protected paths and branches, Conventional Commits and the `stopGate` commands before you stop.
