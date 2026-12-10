---
name: coding-agents-efficient-work
description: >-
  Use whenever a bot requests or runs a coding-agent build. Wait for completion
  events, resolve one closed blocker list, and send questions to the bot or
  owner who can decide them.
---

# Coding agents efficient work

## Wait for completion events

Start long builds, test suites, and reviews in the background when the environment can notify the bot. Give the requester the expected duration and what happens on completion. End the turn and resume when the background job, cloud agent, or routine webhook reports completion. If using a completion marker, record the exit status so a failed run can also wake the bot.

Read the result on completion. A run that materially exceeds its expected duration warrants a single diagnostic check. Use the completion event for normal status updates.

## Resolve a closed blocker list

Run one [build grill](../code-grill-before-build/SKILL.md) before implementation. List design, interfaces, data and financial effects, security, failure modes, and verification wherever a decision can block the build. Give each blocker one question and a recommended answer. Lock the plan when the blockers are answered.

After lock, fix material findings affecting money, security, or data. Record newly discovered issues outside the agreed blocker list as risks with a reason for deferral. Keep review rounds bounded and complete the agreed acceptance checks before delivery.

## Ask the decision maker

Send the blocker questions to the requesting bot. A bot that requests and runs its own build answers questions within its domain. When the answer depends on the owner's context, preferences, spending, or account choices, ask the owner directly with one short question. Involve a manager bot when the request is routed to it or requires an approval it owns.

Include these rules in the instructions for each bot that requests or runs coding-agent work. Report what was completed, what was checked, and which limitations or risks remain.
