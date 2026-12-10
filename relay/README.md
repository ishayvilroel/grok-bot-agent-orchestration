# YouTube WebSub relay

The Cloudflare Worker receives YouTube's Atom notifications from the WebSub hub and sends signed JSON to the configured Grok Bot routine webhook. See the [setup and deployment guide](../README.md#set-up-the-relay).

## Channel configuration

Edit `CHANNELS` under `[vars]` in [wrangler.toml](wrangler.toml). It is a JSON object whose keys are descriptive labels. Each entry has a unique `channelId`, a `urlVar` naming the webhook URL binding, and a `tokenVar` naming the signing key binding. Set the corresponding URL and secret when adding a channel. The Worker routes, verifies, tests, and renews the new channel from this configuration.

| Label | Example YouTube channel ID | Webhook URL binding | Signing key secret |
| --- | --- | --- | --- |
| `demo_a` | `UCxxxxxxxxxxxxxxxxxxxxxA` | `DEMO_A_URL` | `DEMO_A_TOKEN` |
| `demo_b` | `UCxxxxxxxxxxxxxxxxxxxxxB` | `DEMO_B_URL` | `DEMO_B_TOKEN` |

Channel IDs start with `UC` followed by 22 letters, digits, underscores, or hyphens. Binding names start with a letter or underscore and can also contain digits after the first character. Each channel uses different names for its URL and key, and both bindings contain strings. `CHANNELS`, `CALLBACK_URL`, and `HUB_SECRET` are reserved. A missing, empty, or invalid channel list disables forwarding and renewal until corrected.

## HTTP behavior

| Request | Result |
| --- | --- |
| `GET /` with one supported mode (`subscribe` or `unsubscribe`), one exact configured topic URL, and one nonempty challenge | `200` with the challenge as plain text |
| Plain `GET /`, invalid verification parameters, or any unsupported method and path | `404` |
| `POST /` with a missing or invalid signature, a body exceeding 64 KiB, or unavailable channel configuration | `202`, dropped |
| `POST /` with a valid signature and a body within 64 KiB | `204`, including when entries are skipped or a webhook fails |
| `POST /test` with a body exceeding 64 KiB or missing or invalid signature | `413` or `401`, respectively |
| Authenticated `POST /test` with valid configuration and invalid JSON, video ID, or channel ID | `400` |
| Authenticated `POST /test` with unavailable channel configuration or an unset channel URL or key | `500` |
| Authenticated `POST /test` with a webhook HTTP error, network failure, or timeout | `502` |
| Authenticated `POST /test` with valid IDs and a successful webhook call | `204` |

Hub notifications carry `X-Hub-Signature: sha1=<hex>`. The Worker verifies HMAC-SHA1 over the raw body with `HUB_SECRET` using a constant-time digest comparison. `POST /test` uses `X-Test-Signature` and accepts the same digest with or without the `sha1=` prefix. Its JSON input requires `channel_id` and `video_id`.

Each Atom entry with a configured channel ID and a valid 11-character video ID is forwarded independently. The tag extractor skips tombstones, comments, repeated ID tags, and unrecognized channels. Forwarding has a 10-second timeout. The hub sees a success status when a webhook fails, so recovery from a failed forward requires an external retry.

## Forwarded request

```http
POST /grok-bot/routine-webhook/demo-a HTTP/1.1
Content-Type: application/json
X-Relay-Signature: t=<unix-seconds>,v1=<64-lowercase-hex-digits>

{"video_id":"A0000000000","channel_id":"UCxxxxxxxxxxxxxxxxxxxxxA","source":"websub"}
```

The Worker sends `v1` as HMAC-SHA256 of the timestamp, a literal dot, and the exact JSON body, using the channel token as the key. The key stays within the Worker. The receiver verifies the MAC over the raw body in constant time and enforces a timestamp tolerance to limit replays.

At 03:00 UTC daily, the Worker posts an asynchronous subscribe request to the hub for each configured topic with the callback, hub secret, and requested lease of 864,000 seconds (10 days). Verification of those subscriptions comes back through `GET /`.
