# Grok Bot coding skills

These operating rules guide the coding bot and the bots that dispatch work to it. Read each skill's frontmatter to decide when to load it. Follow the [build brief](code-grill-before-build/SKILL.md) to start a coding task, and use the review and brainstorm skills when a request calls for analysis.

| Skill | What it does | When to use |
| --- | --- | --- |
| [code-grill-before-build](code-grill-before-build/SKILL.md) | Resolves a closed list of implementation blockers and locks the brief. | Before creating, changing, or fixing code. |
| [coding-agent-prompt-quality](coding-agent-prompt-quality/SKILL.md) | Turns locked decisions into a self-contained prompt with acceptance checks. | Before dispatching a build or a focused follow-up. |
| [coding-agent-order-and-failover](coding-agent-order-and-failover/SKILL.md) | Chooses builders, coordinates parallel sessions, and preserves handoffs. | When running or switching a coding agent. |
| [coding-agents-efficient-work](coding-agents-efficient-work/SKILL.md) | Sets the rules for event-driven waiting, blocker ownership, and bounded review. | When a bot requests or runs coding-agent work. |
| [coding-agent-verification-rules](coding-agent-verification-rules/SKILL.md) | Requires evidence, real entry-point testing, independent review, and regression checks. | From the start of any code task through delivery. |
| [create-verification-skill](create-verification-skill/SKILL.md) | Creates or updates a project-local feature map and verification harness. | After implementation and before reporting done. |
| [multi-agent-brainstorm](multi-agent-brainstorm/SKILL.md) | Runs independent answers, cross-critiques, and revisions across a pair or trio. | When the owner or a manager requests a structured discussion. |
| [astra-challenge-review](astra-challenge-review/SKILL.md) | Runs a read-only Astra review and routes material findings to a specialist. | When the owner asks to challenge a document, plan, or idea. |

## Names in this collection

| Source name | Published name |
| --- | --- |
| Coding agent order and failover (source display name for the fallback skill) | `coding-agent-order-and-failover` |
| `cloudagent-prompt-quality` | `coding-agent-prompt-quality` |
| `codex-claude-brainstorm` | `multi-agent-brainstorm` |

The brainstorm name reflects its GitHub Copilot CLI participant. The other five skills retain their source names. See [the relay verification skill](../verification/verify-grok-bot-websub-relay/SKILL.md) for a working example of the project-local format.
