---
name: coding-agent-verification-rules
description: >-
  Load at the start of a code task. Establish proof of done, use the real
  application, request review in a fresh context, classify reversibility, and
  turn accepted corrections into deterministic checks.
---

# Coding agent verification rules

Set acceptance checks in the [build brief](../coding-agent-prompt-quality/SKILL.md) before implementation. The coding agent writes implementation and checks. The coding bot runs verification commands, reviews the evidence, and reports gaps.

## 1. Define proof of done

- Specify what will prove every outcome. Choose an automated test, build, lint, type check, fixture comparison, screenshot, or source comparison as appropriate.
- Give the builder the exact verification commands and expected results. Put the project's standard verification command in its agent instructions. Require commands and output or other evidence in the handoff.
- For unattended Claude Code sessions that support it, set a precise `/goal`, such as having the affected tests pass and lint succeed. Use a command Stop hook for a machine-enforced condition. A command hook can return exit status 2 with actionable stderr to block stop. Account for `stop_hook_active` and the CLI's block cap to avoid a loop.

## 2. Use the application as a user

- Drive the public entry points documented in the [project verification skill](../create-verification-skill/SKILL.md). Observe the response and side effects. Unit tests and type checks are part of the evidence.
- Use the repository's launch and drive recipe. When available, Claude Code's `/run` and `/verify` can help exercise the real app. Use a documented launch recipe when local dependencies, seed data, or multiple processes affect readiness.
- Compare UI captures with the approved reference when visual behavior matters. Save the command, screenshots, transcripts, or response bodies with the change and state any unverified environment or path.

## 3. Review with a fresh context

- For substantial work, get one independent plan review before implementation. After implementation, provide a fresh reviewer with the spec, diff, and test evidence. Ask for correctness findings, missing requirements, and significant uncovered cases. Keep style out of scope.
- Use Claude Code's `/code-review`, a read-only reviewer, or the optional Codex review integration if available. Run the review without fix or publish actions. Keep automatic cross-tool review gates off by default.
- Check whether the tests exercise observed behavior and real failure paths. Confirm the acceptance criteria against the diff yourself. Follow the bounded review rules for new findings after the plan is locked. [Coding agents efficient work](../coding-agents-efficient-work/SKILL.md)

## 4. Classify reversibility and blast radius

A **two-way door** is a change whose effects can be reversed by restoring the previous state. For a local change, record the affected files and the workflow that would change once released. A **one-way door** has effects that can outlast a rollback, such as a destructive migration, sent messages, or a public release. Record affected users, data, and systems and obtain the applicable human approval.

Have someone other than the builder check the classification. Enforce hard boundaries through tool permissions, hooks, or CI. Protect credential files and require the appropriate approval for irreversible operations.

## 5. Make corrections deterministic

- Add a regression check for each accepted correction. Choose the smallest mechanism that detects the failure, such as a type invariant, lint rule, behavior test, command hook, or CI check. Exercise the failure case and verify the corrected behavior.
- Keep required constraints in the code, harness, or tool configuration. Use agent instructions for context the tool cannot infer from the repository. Word error messages so they identify the root cause.
- Check that automation actually enforces the rule. A model-based hook applies judgment, while a command check can enforce a specified exit condition. Exercise any blocking hook against a case it must reject.

## Before delivery

Confirm the acceptance checks ran, the real workflow produced retained evidence, and a separate context reviewed the change. Record the blast radius and any required approval, deterministic regression checks, residual risks, and untested paths. Check for secrets, temporary files, and debugging leftovers. Give the dispatcher the changed files, agent, model, check commands, and results.
