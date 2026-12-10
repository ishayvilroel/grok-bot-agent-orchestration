---
name: coding-agent-prompt-quality
description: >-
  Use before a coding bot dispatches a code change to Codex CLI, Claude Code,
  Grok Build, or GitHub Copilot CLI. Write a self-contained build brief with
  testable outcomes, locked decisions, and verification commands.
---

# Coding agent prompt quality

Write an English prompt that a fresh session can execute without access to earlier conversations. Carry forward all implementation decisions from [code grill before build](../code-grill-before-build/SKILL.md). Select the agent and model using [coding agent order and failover](../coding-agent-order-and-failover/SKILL.md).

## Build brief

```text
# Title
Name the feature or fix.

# Done when
- [ ] Observable user-facing outcome.
- [ ] Required technical behavior or interface.
- [ ] Authorized delivery artifact, such as a PR or local diff.

# Context
- Repository and starting branch, checkout, or worktree
- Existing behavior and audience
- Locked decisions, relevant files, and what each attachment shows

# Requirements (must)
1. Required behaviors, failure cases, and exact interface or product copy.

# Requirements (should, if cheap)
- Optional work with a clear boundary.

# Out of scope
- Excluded features, deployment, and account operations.

# Stack and constraints
- Supported versions, permitted dependencies, and required file layout.
- For parallel work, list owned files, fixed interfaces, and shared-file owners.

# Quality bar
- Match repository conventions. Include accessibility, security, and compatibility
  expectations that apply to the change.

# Verification
1. Exact commands or real user-facing workflows to check.
2. Expected results and evidence to collect.
3. Integration checks for the combined result when work is split.

# Deliverable back to dispatcher
- Authorized PR link or local handoff, files touched, check outputs, and blockers.
```

## Dispatch checks

- Cover relevant edge cases and exact user-visible copy. Attach visual references or full specifications when they carry requirements.
- Give the agent the code task and its authorized Git delivery steps. The coding bot handles repository creation and deployment when the request calls for them.
- Keep tokens, passwords, environment file contents, and login steps out of the prompt.
- For parallel sessions, include the locked interfaces verbatim, specify the files to leave untouched, and request subagents for independent work when available.

## Follow-ups and small fixes

For a follow-up, identify what failed, what needs to change, which behavior to preserve, and the exact verification. For a small fix, use the same structure in brief form with an observable outcome, the file or behavior in scope, and a check. Read the result against **Done when** and send a focused list for any remaining gaps.
