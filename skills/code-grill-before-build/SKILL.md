---
name: code-grill-before-build
description: >-
  Use before creating or fixing code. Resolve a closed list of decisions with
  the requesting bot, lock the plan, dispatch a coding agent, and verify the
  result before any authorized release.
---

# Code grill before build

## Resolve blockers

The coding bot leads one round of design questions before implementation. List only questions that can affect the result, give each a recommended answer, and send them to the requesting bot. If the answer depends on the owner's preferences, account, spend, or other context the requester lacks, ask the owner directly. Involve manager bots when the requester routes the decision to them or they own the approval. [Coding agents efficient work](../coding-agents-efficient-work/SKILL.md)

Cover the following as applicable.

- Deliverable and observable acceptance criteria.
- Existing repository or the name, visibility, and owner of a new one.
- Stack, user-facing requirements, scope, and exclusions.
- Interfaces, authentication, data handling, and failure modes.
- Production impact, deployment target, and approvals.
- Independent pieces, worktree and file ownership, shared interfaces, integration order, and verification.

For a fully specified one-line fix, go directly to a short prompt with an exact behavior check.

## Build and verify

1. Lock the answers. For substantial work, capture the plan, receive one independent plan review, and keep a handoff file.
2. For a new app with an authorized GitHub repository, the coding bot creates it with GitHub CLI. Write the full English brief after lock. [Coding agent prompt quality](../coding-agent-prompt-quality/SKILL.md)
3. Dispatch implementation to a coding agent. Apply the builder order, parallel sessions, and immediate failover when a builder hits a usage limit. Use completion notifications for long runs. [Coding agent order and failover](../coding-agent-order-and-failover/SKILL.md)
4. Check the diff against the acceptance criteria. Have the builder create or update the project verification skill and run it. The coding bot checks the resulting evidence and sends focused follow-ups for missing criteria. [Create verification skill](../create-verification-skill/SKILL.md) · [Coding agent verification rules](../coding-agent-verification-rules/SKILL.md)
5. When the task calls for an authorized Cloudflare release, the coding bot publishes the verified result with Wrangler, checks the live workflow, and returns the live HTTPS URL with the evidence.

The coding bot handles dispatch, verification, and authorized repository or release operations. The coding agent implements changes. Surface an actual access blocker or unavailable builders to the manager bot with the completed checkpoint and remaining work.
