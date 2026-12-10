---
name: astra-challenge-review
description: >-
  Use when the owner requests a critique of a document, plan, or idea, or an
  ongoing discussion with Astra. The coding bot runs gpt-6-astra in Codex CLI
  with read-only access and web search. A specialist validates material
  findings before drafting a new document version.
---

# Astra challenge review

## Intake and source protection

The manager bot gives the coding bot the review goal, source files or idea, constraints, and whether the owner requested one review or an ongoing discussion. For example, ask whether a caching-layer design covers invalidation, failure recovery, and observability. The manager also chooses a specialist bot to assess the findings.

Copy the approved inputs into an isolated scratch directory and convert documents to readable text where needed. Record checksums of the original input files before the run. Put the goal, relative input filenames, and required response fields in `prompt.md`. Ask for current official sources and keep confidential material out of prompts and search queries.

## Run the review

Set `review_dir` to the isolated directory containing `prompt.md`. For a one-shot review, run an ephemeral session.

```bash
(
  cd "$review_dir" &&
    codex --search exec -m gpt-6-astra -c model_reasoning_effort=xhigh \
      -s read-only --skip-git-repo-check --ephemeral \
      -o review.md - < prompt.md > run.log 2>&1
)
```

For an ongoing discussion, replace `--ephemeral` with `--json`, write stdout to `round-1.jsonl`, and save the thread ID from the `thread.started` event. Put the next question in `round-2.md` and set `review_session` to that ID.

```bash
(
  cd "$review_dir" &&
    codex --search exec resume --skip-git-repo-check \
      -m gpt-6-astra -c model_reasoning_effort=xhigh \
      -c sandbox_mode=read-only -o round-2-answer.md \
      "$review_session" - < round-2.md > round-2.log 2>&1
)
```

Keep `--search` before `exec`. Supply the explicit thread ID, model, reasoning effort, and read-only sandbox every time a discussion resumes. Confirm the installed CLI supports the flags and check its run metadata. After each run, confirm the original checksums match. Stop and report a mismatch or repeated execution failure.

## Findings and application

Ask for each material finding's location, problem, source, severity, and shortest proposed wording. Label claims **documented** or **assessment**. In a discussion, ask for the direct answer, sources, reasoning, and open questions.

A document receives one Astra review unless the owner requests another. The coding bot saves the review to an agreed, unused path and reports the model, effort, sandbox, findings, and checksum result to the manager. The specialist checks each finding against authoritative evidence, applies material verified fixes in a new version, and preserves the approved original. Keep review history in the handoff and keep the final document concise.

The manager reports the new version's path, changes, dismissed findings, and verification gaps. If no appropriate specialist was available, say so. The owner decides whether to adopt the new version.
