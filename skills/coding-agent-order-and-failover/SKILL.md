---
name: coding-agent-order-and-failover
description: >-
  Use when a Grok Bot coding bot dispatches a build, splits work across sessions,
  or handles an agent usage limit. Defines builder order, handoffs, and the
  verification expected before delivery.
---

# Coding agent order and failover

## Builder order

1. Use **Codex CLI** with the **newest Sol model**, reasoning **high**, or **Claude Code** with **Opus**, effort **high**. Use both when the task plan calls for it. Confirm the model identifier and effort flags in the installed CLI.
2. Use **Grok Build** as the backup. In Grok Build, only Grok models.
3. Use **GitHub Copilot CLI** next.

When an agent hits a usage limit, move to the next available builder immediately. If every builder is unavailable, give the manager bot the checkpoint, remaining work, and the reason each builder is unavailable.

## Prepare and run

- Resolve blockers with [code grill before build](../code-grill-before-build/SKILL.md). Write a self-contained, secret-free brief with [coding agent prompt quality](../coding-agent-prompt-quality/SKILL.md).
- For substantial work, write a plan, get one independent review of the plan, and maintain a session handoff file.
- Start CLI agents in a fresh session in the assigned checkout. Dispatch Grok Build with the repository URL, intended branch, full brief, and the selected Grok model.
- For resumed work, add a Handoff section with the branch, checkpoint, PR link if available, completed work, remaining work, and verification state. Ask the agent to read recent commits and the diff before editing.
- For a follow-up within the same session, specify the concrete gaps, required changes, behavior to preserve, and how to verify. Use completion notices for long runs. [Coding agents efficient work](../coding-agents-efficient-work/SKILL.md)

## Parallel sessions

Run independent pieces in parallel when the following conditions hold.

1. Assign each session its own branch and checkout or worktree. Give each session a single goal and ask it to use subagents for independent work when available.
2. Give every file one owner. Shared schemas, configuration, and lockfiles have a designated owner who coordinates changes.
3. Fix interfaces before the split and put the same signatures, formats, and fixtures in every affected brief.
4. Send the manager bot the session plan, file ownership, dependencies, and merge order before launching.
5. Integrate on one branch and run the full test suite, applicable lint and type checks, and the project verification skill on the combined result.

Run dependent work after its interface is fixed. Sequence pieces when the conditions for parallel work cannot be met. A limit in one session triggers failover for that session.

## Switch builders

1. Treat a usage limit or expired login as an availability issue. Use a focused follow-up for a failed test, code defect, or incomplete result.
2. Preserve the working changes before ending the previous session. Commit and push a checkpoint where authorized. For local-only work, keep the assigned checkout and current diff. Update the handoff with the branch, checkpoint, completed and remaining work, and verification state.
3. Give the next available builder the same scope, constraints, and verification criteria. Start a fresh session from the checkpoint.
4. Report the takeover and checkpoint to the manager bot. If source-control access blocks the handoff, report the access issue. Use the CLI's supported sign-in flow through the owner when credentials need renewal.

## Verify and deliver

Read the diff against **Done when**. Run or update the [project verification skill](../create-verification-skill/SKILL.md) and confirm the evidence. Check for secrets, temporary debugging, and stray files. Send gaps back to the builder with reproduction and acceptance checks.

Include the changed files, verification evidence, agent, model, effort, and any failover in the PR or handoff. The coding bot handles authorized publishing from the verified result and reports the live URL when applicable. Keep credentials in the CLI's login flow and keep secrets out of logs, prompts, and handoff files. Get approval for destructive Git operations.
