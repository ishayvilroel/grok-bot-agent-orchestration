---
name: multi-agent-brainstorm
description: >-
  Use when the owner or a manager bot requests a structured brainstorm with
  Codex CLI, Claude Code, and GitHub Copilot CLI. The coding bot runs a pair
  or trio through independent answers, cross-critiques, and revisions.
---

# Multi-agent brainstorm

The coding bot runs this discussion in read-only sessions. Use the trio by default, or the pair the requester selects. The default is two loops. For an edge-case assessment before a build, use at least two loops and give the requester a prioritized list of issues with proposed fixes and whether each affects the spec, implementation, or an already covered case. For example, a caching-layer design can be challenged on invalidation, concurrent refresh, and recovery from missing data.

## Prepare the discussion

Collect the question, decision it should support, participants, loop count, relevant constraints, and background documents. Ask the requester once for any missing decision. Mark a security-oriented discussion as security-focused QA covering controls, failure modes, and testable acceptance criteria.

Copy approved background into an isolated directory. Strip private data, account details, and secrets. Convert files to readable text where needed and use relative filenames in prompts. Record checksums of the originals before and after the run. Stop and report a mismatch.

Keep a run directory with `brief.md`, `prompts/`, `run-log.md`, `state.md`, and one `loop-N/` per cycle. Save prompts as sent and preserve each participant's output verbatim. Record each run's tool, model, effort, session ID, restrictions, exit status, and duration. Use `state.md` to track the current phase and any stopped participant.

## Configure the participants

| Participant | Model and controls |
| --- | --- |
| Codex CLI | Newest Sol model, reasoning high, read-only sandbox, apps and plugins disabled. Pass the model, effort, read-only sandbox, and explicit session ID on resume. |
| Claude Code | Opus, effort high. Use a read-only file and web tool allowlist, disable writes and shell execution, and load an empty MCP configuration. Resume using the saved session ID. |
| GitHub Copilot CLI | Prefer a non-OpenAI model from the CLI's available list for model diversity. When model discovery is unavailable and Sol is usable, use it explicitly and record the choice. Use a read-only file tool allowlist, disable built-in MCP servers and session syncing, and deny shell, writing, and memory tools. Enable public web access only when requested. |

Confirm the model, flags, tool restrictions, and availability in the installed CLI before dispatch. Use an existing authenticated session and report missing access through the normal owner sign-in process. Keep account actions, private connectors, login files, and credentials outside the session. If the CLI cannot enforce read-only operation and the required tool boundaries, record the blocker for that participant.

## Run each loop

Launch the phase's independent calls together. For long phases, rely on completion notifications. Check successful exit, nonempty output, expected model, and restrictions before using a result.

1. **Answer.** Send the same brief to each participant without the other answers. Ask for a position, assumptions, options considered, risks, open questions, and evidence that would change the position. Save each response as `<participant>-answer.md`.
2. **Challenge.** Give each participant the other answers. Ask for one section per peer with material unsupported claims, specific hard questions, overlooked risks, and ideas worth adopting. In a trio, also ask where the other two agree and could both be wrong. Save each response as `<participant>-critique.md`.
3. **Revise.** Give each participant the critiques of its answer. Ask it to answer each hard question, mark each challenge accepted, partly accepted, or rejected with a reason, then provide the full revised position and main changes. Save each as `<participant>-revised.md`.

Every prompt states the read-only, discussion-only scope. Ask participants to label factual claims as **documented** with a public source or **assessment**. After the first loop, use each revised answer as its next starting answer. For more than three loops, start fresh sessions in later loops with the latest answers in files. After each loop, assemble a verbatim transcript and update `state.md`.

## Handle a stopped participant

Retry an isolated transient failure once. If an output is missing, record the phase, tool error, and reset time if reported. When Claude Code is unavailable because of login or a usage limit, start a separate read-only Codex session named `codex2`. Give it the accumulated files so it can continue the interrupted phase. Record the substitution and preserve Claude Code's original work.

On any other repeated failure or usage limit, stop that participant. Continue with the remaining pair if possible and identify the participant who stopped in the next prompt. With fewer than two available, save state and report the blocker. Keep absent output marked as absent and keep the builder failover process outside this discussion.

## Report to the requester

Write a brief `summary.md` with the participants and models, loops completed, points of agreement and disagreement, open questions, revisions, unavailable steps, and unverified claims. Report the evidence location and original-file checksum result. Include a coding-bot recommendation only when the requester asks for one, labelled separately from the participants' views.
