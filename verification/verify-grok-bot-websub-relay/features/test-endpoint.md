# Manual test endpoint

## Sub-features

- `POST /test` accepts JSON with a configured `channel_id` and a valid 11-character `video_id`. Its `X-Test-Signature` is the HMAC-SHA1 of the raw body with the hub secret, with an optional `sha1=` prefix.
- The manual request follows the same webhook forwarding and signing path as a hub notification. Success returns 204.
- Errors are 400 for malformed JSON or IDs, 401 for invalid authentication, 413 for oversized payloads, 500 for missing target configuration, and 502 for downstream delivery errors.

## How to get to it (user POV)

Send a signed JSON POST to the Worker's `/test` route to check the forwarding path without waiting for an upload. The relay README documents the live request format. This map uses local fixture keys and a stubbed target.

## Driving it with drive.mjs

Preconditions: Run from the repository root with the sample config. The harness signs both manual forms with the synthetic hub secret.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs test-endpoint
```

Observed result. Bare and prefixed signatures each yield a verified webhook POST and status 204. The harness observes 400, 401, 413, and 500 with zero calls for the corresponding rejected requests. A target that returns 503 yields a Worker response of 502.

## Gotchas

The inbound signature uses the hub secret. The outbound signature uses the channel's token, and the forwarded payload carries `source: "websub"` on this route as well.
