# Cron lease renewal

## Sub-features

- `relay/wrangler.toml` defines the original daily trigger `0 3 * * *` at 03:00 UTC.
- `scheduled` queues one renewal POST per configured channel using the `https://pubsubhubbub.appspot.com/subscribe` endpoint.
- Each form carries the channel topic, `hub.mode=subscribe`, the Worker callback, `hub.secret`, `hub.lease_seconds=864000`, and `hub.verify=async`.

## How to get to it (user POV)

Cloudflare triggers the Worker once a day. Each renewal requests a ten-day lease from the hub. The hub then verifies the callback with a challenge GET.

## Driving it with drive.mjs

Preconditions: Run from the repository root. Doctor checks the cron expression and example callback. The harness supplies a synthetic hub secret and collects the promise passed to `waitUntil`.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs cron-renewal
```

Observed result. Two form-encoded hub POSTs request an 864,000-second lease, one per configured channel. Missing callback or secret triggers zero calls. The stub responds with 202.

## Gotchas

The harness drives `scheduled` locally and inspects its outbound form. It redacts the secret field after verifying that the value matches the fixture.
