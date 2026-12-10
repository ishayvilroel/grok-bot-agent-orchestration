# Signed notification forwarding

## Sub-features

- `POST /` verifies the raw Atom bytes against an `X-Hub-Signature` containing `sha1=<hex>`, keyed by `HUB_SECRET`.
- The Worker extracts `yt:videoId` and `yt:channelId` and sends one JSON POST for each valid entry to that channel's configured routine webhook. Comments, tombstones, malformed IDs, and unknown channels are skipped.
- Each POST has a timestamped `X-Relay-Signature` with HMAC-SHA256 over the exact timestamp and JSON body, using that channel's configured token as the signing key.

## How to get to it (user POV)

A configured YouTube channel uploads a video. The WebSub hub sends a signed feed to the callback, and the matching Grok Bot routine receives the relay's POST.

## Driving it with drive.mjs

Preconditions: Run from the repository root with the shipped example channels. The harness signs the feed with a synthetic hub key and supplies separate synthetic signing keys to both targets.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs signed-notification
```

Observed result. The Worker returns 204 and sends exactly one signed JSON POST to each target for the two valid entries. The harness verifies the receiver-facing signature against each target's key and the exact body received. A webhook response of 503 still yields 204 on the hub route.

## Gotchas

The Worker uses the token as its signing key. The forwarded payload contains `video_id`, `channel_id`, and `source`. The hub receives its acknowledgment after the forward attempt, and the Worker logs any downstream failure.
