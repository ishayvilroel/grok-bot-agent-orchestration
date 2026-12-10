# Signature rejection

## Sub-features

- The hub route drops missing, malformed, or nonmatching HMAC-SHA1 signatures with a 202 response status and zero outbound calls. The hub header requires the `sha1=` prefix and a 20-byte hexadecimal digest. The Worker compares equal-length digests in constant time.
- The Worker caps request bodies at 64 KiB. An oversized hub request gets 202. An oversized manual request gets 413.
- The manual route rejects a missing or invalid `X-Test-Signature` with 401 and zero outbound calls.

## How to get to it (user POV)

A sender posts an unsigned or incorrectly signed notification to the callback, or changes a body after signing it. For a manual smoke test, the same class of error appears at `POST /test`.

## Driving it with drive.mjs

Preconditions: Run from the repository root with the example configuration. The harness creates a valid feed as the baseline and then varies its signature, body, and size.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs signature-rejection
```

Observed result. Missing, unprefixed, malformed, and mismatched hub signatures and an oversized body return 202 with zero webhook calls.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs test-endpoint
```

Observed result. The missing and invalid manual signatures return 401 and the oversized payload returns 413. Those cases cause no webhook calls.

## Gotchas

Consult outbound evidence to distinguish a dropped hub request from delivery. The 202 status acknowledges receipt of a request the Worker dropped.
