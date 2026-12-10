---
name: create-verification-skill
description: >-
  Use after a coding agent implements a change and before reporting done.
  Create or update a project-local verification skill and feature map, drive
  the real user-facing entry points, and preserve the evidence.
---

# Create verification skill

> Adapted from pstack's `create-verification-skill` by Lauren Tan (poteto), pstack v0.15.27, under the MIT license. [Upstream skill at commit 6b78e9f4e46c75d1697d837e51f07c2692e60b24](https://github.com/cursor/plugins/blob/6b78e9f4e46c75d1697d837e51f07c2692e60b24/pstack/skills/create-verification-skill/SKILL.md) · [Third-party notice](../../THIRD_PARTY_NOTICES.md)

Use the existing `verify-<app>` skill when the project already has one. The coding bot specifies the proof needed and asks the builder to update or create the skill and harness using [coding agent prompt quality](../coding-agent-prompt-quality/SKILL.md).

## Inspect the repository

Identify the main surface a user actually touches and the repository's documented launch command. Find its configuration, seed data, authentication, and readiness checks. Prefer the project's existing browser, CLI, or HTTP harness. Pick evidence the user can observe, such as a screenshot, terminal transcript, HTTP response, or resulting state.

Determine how to isolate ports, data, and processes. If the documented launch fails, fix it within scope or record the precise blocker. Label any temporary verification fixture and give cleanup ownership of that fixture.

## Write the skill

Create `verify-<app>/SKILL.md` in the repository's skill or verification directory. Its YAML frontmatter declares the name and describes the app, its surface, and when to use the skill. Use commands, paths, and readiness checks from the project.

| Section | Required content |
| --- | --- |
| Launch | Exact launch command, isolated resources, and how to tell the app is ready to use. Include migrations and seed data when needed. |
| Doctor | A read-only check of the expected build, process, configuration, and authentication as applicable. |
| Drive | Exact actions through the real user entry points, with stable selectors, routes, or prompts. |
| Evidence | Where to save the action, observed response, resulting state, and applicable side effects. Stub services at external boundaries and verify what any dry-run mode actually skips. |
| Cleanup | Remove only processes and scratch data created by the run. Evidence remains at the documented path after cleanup. |
| Helpers | Make included scripts executable and document how to invoke them. |

## Map the features

Put the index, prerequisites, harness conventions, and proof standard in `features/README.md`. Create one file per user-facing feature. Map every **Done when** item and must requirement across those files. Use these H2 sections in order.

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with <harness>`, beginning with `Preconditions:` and giving an exact command and an observable result for every action.
4. `Gotchas`

If a prerequisite is missing, report the scenario as blocked and record the cause in Gotchas. Keep expected behavior intact. When the project has a test runner, add behavior checks for acceptance criteria that need coverage through the real entry points.

## Run and maintain

1. The builder runs Launch, Doctor, at least one mapped Drive flow, evidence collection, and Cleanup end to end. Repeat cleanup after failures and check that the evidence is still present.
2. The coding bot reads the skill and map against **Done when**, runs Doctor and an acceptance flow or inspects that run's log, and checks the saved evidence. Send a focused follow-up for gaps.
3. Report what passed, where the evidence lives, and what remains unverified, including any target behavior omitted by a substitute environment. Where the task includes an authorized release, verify the live entry point as applicable.
4. Keep the skill, map, and tests with the change that affects them.

For complex concurrent state machines, consider a targeted formal model after ordinary verification is in place and the manager approves. Pick one critical invariant, show the check can fail against a broken case, and leave a repeatable command for future changes.
