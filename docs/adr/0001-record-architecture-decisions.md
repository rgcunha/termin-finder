# 0001. Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Decisions made during development get lost: months later nobody (including Claude) remembers why a library, pattern or trade-off was chosen, and the same debates restart.

## Decision

Record every significant decision as an Architecture Decision Record in `docs/adr/`, using `0000-template.md`. "Significant" means hard to reverse, affects more than one module, or chooses between real alternatives (a database, an auth approach, a state-management library, a deployment target).

ADRs are immutable once accepted; a changed decision gets a new ADR that supersedes the old one.

## Consequences

- A short write-up is required before significant changes; `/js-harness:adr` makes it quick.
- Claude reads `docs/adr/` before proposing designs, so earlier decisions are respected or explicitly revisited.
