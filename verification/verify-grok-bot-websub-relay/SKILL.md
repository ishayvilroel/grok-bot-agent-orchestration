---
name: verify-grok-bot-websub-relay
description: >-
  Verify the grok-bot-websub-relay HTTP Worker after a change to its routes, channel
  configuration, signing, or scheduled subscription renewal, or before
  reporting the relay ready for review.
---
# Verify the YouTube WebSub relay

## Launch

Run from the repository root with Node.js 22 or later. The harness imports [relay/worker.js](../../relay/worker.js) directly and drives the same `fetch` and `scheduled` entry points Cloudflare calls. It supplies real Web `Request` objects, the example configuration, and synthetic signing keys. The harness replaces external `fetch` calls with a local boundary stub. It starts no server and needs no cloud account.

## Doctor

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs doctor
```

This read-only check verifies the Node version, imports the Worker's two entry points, and parses `CHANNELS` from [relay/wrangler.toml](../../relay/wrangler.toml) using the Worker's parser. With the shipped configuration, it reports two channels and checks the sample callback, target URLs, and cron expression.

## Drive

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs
```

The command runs Doctor, then checks all six scenarios in the [feature map](features/README.md). Each scenario asserts HTTP outcomes and external calls before it prints a `PASS` line. Run an individual scenario with the exact command in its feature file. For the automated test suite, run `node --test` from the repository root.

## Evidence

A successful full run refreshes [verification/evidence/latest/](../evidence/latest/).

| File | What it records |
| --- | --- |
| [requests-and-responses.json](../evidence/latest/requests-and-responses.json) | Inbound requests, response status, headers, and body. Large fixture bodies are summarized by byte count. |
| [forwarded-calls.json](../evidence/latest/forwarded-calls.json) | Webhook POSTs, exact JSON bodies, presence of `X-Relay-Signature`, and independent HMAC verification of the forwarded body. |
| [cron-renewals.json](../evidence/latest/cron-renewals.json) | Hub POSTs and decoded renewal parameters, including the lease and verification mode. |
| [run.txt](../evidence/latest/run.txt) | Doctor output and a result for each scenario. |

Signatures and the hub secret form value are redacted. Evidence covers local Worker behavior. Live hub delivery, the Cloudflare scheduler, and Grok Bot routine execution require a deployed verification run.

## Cleanup

The harness restores the original `fetch` in a `finally` block, including after a failed check. It has no listener, child process, or scratch files to remove. After cleanup, a full run checks that each of the four evidence files still exists.
