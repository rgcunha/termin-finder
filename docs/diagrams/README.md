# Diagrams

Diagrams are [Mermaid](https://mermaid.js.org) blocks written inline in Markdown, so GitHub renders them in PRs and the file view with no tooling:

- **Per feature:** class, sequence and ER diagrams live in the change's `plan.md`.
- **Cross-cutting** (shared flows, state machines, pipelines): one Markdown file per diagram here.
- **Architecture model (optional):** if `.harness.json` → `architectureModel` is `"likec4"`, the living C4 model is `docs/architecture/model.c4`. Don't duplicate its boxes in Mermaid.

To check a diagram's syntax and layout locally: `bunx @mermaid-js/mermaid-cli -i file.md -o /tmp/file.png` (one PNG per block). Don't commit rendered Mermaid images.
