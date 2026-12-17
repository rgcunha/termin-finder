# Specs

One folder per change: `docs/specs/<NNN>-<slug>/`, created with `/js-harness:spec` (full profile) or `/js-harness:plan` (lean profile). Each links the intent it comes from (`docs/intents/`).

| File                      | Stage                          | Answers | Contains                                                                                                                                                                                                                                    |
| ------------------------- | ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spec.md`                 | Spec (full only)               | What    | Acceptance criteria (EARS), non-goals, user flows, UI states, policy and security concerns, open questions                                                                                                                                  |
| `mockups/`                | Spec (or plan, without a spec) | What    | Self-contained HTML mockups (and PNG screenshots) for any UI                                                                                                                                                                                |
| `plan.md`                 | Plan                           | How     | Approach, technical design (Mermaid class/sequence/ER diagrams, interface contract, data migration), rejected alternatives, risks, changed files, ordered tasks with their tests; without a spec also the acceptance criteria and UI states |
| `openapi.yaml` (optional) | Plan                           | How     | Machine-readable contract fragment, if the project uses one                                                                                                                                                                                 |

**Full:** `spec.md` and the mockups are committed and published as a **draft PR**, reviewed there (comments, mockup links, preview) and signed off explicitly. `plan.md` is then written on the same branch, approved in the session, and the implementation lands in the same PR. **Lean** (or an intent marked `Profile: lean` in a full project): the folder holds just `plan.md` (and `mockups/`), approved in the session.

### Mockup previews

Mockups are self-contained HTML, so they open straight from the repo. To review them in a browser from the PR, have your preview deployment also run on changes to `docs/specs/**` and serve `docs/specs/**/mockups/`, then set `.harness.json` → `previewUrl` to a pattern (e.g. `https://pr-{pr}.example.dev/specs/{spec}/mockups/`) or to `"comment"` if the deploy workflow posts the URL as a PR comment.

The spec is the source of truth for what, the plan for how: when requirements change, update the spec first, then the plan, then the code. When the build departs from the plan, update the plan in the same commit.

The templates come from the js-harness plugin. To add project-specific sections, copy a template (`intent.md`, `spec.md`, `plan.md`) into `.harness/templates/` and edit it; the skills and the critics use the project copy.
