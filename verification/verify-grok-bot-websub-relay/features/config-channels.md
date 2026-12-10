# Config-driven channels

## Sub-features

- One `CHANNELS` JSON string in `relay/wrangler.toml` defines two synthetic example channels, keyed by `demo_a` and `demo_b`. Each entry carries a YouTube `channelId`, a target URL binding name (`urlVar`), and token secret binding name (`tokenVar`).
- Example target URLs use `https://example.invalid/grok-bot/routine-webhook/`; the callback is `https://grok-bot-websub-relay.<your-subdomain>.workers.dev/`.
- The configured list controls the exact topics verified, Atom entries forwarded, manual requests accepted, and subscriptions renewed.
- Missing, malformed, or empty configuration disables processing safely.

## How to get to it (user POV)

Add a descriptor to `CHANNELS`, set its URL binding, and provision its token secret. The deployment configuration names the Worker `grok-bot-websub-relay` and resolves `main = "worker.js"` from the same directory. For the two example channels, Wrangler's documented secret commands are:

```sh
wrangler secret put HUB_SECRET
wrangler secret put DEMO_A_TOKEN
wrangler secret put DEMO_B_TOKEN
```

## Driving it with drive.mjs

Preconditions: Run from the repository root. Doctor reads the sample `[vars]`. The harness applies a third entry and its URL and token bindings in memory.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs config-channels
```

Observed result. An unknown channel gets 404 on verification, 204 with zero forwards on notification, and 400 on `/test`. Adding a third entry through config enables its verification, notification, and manual forward and increases the scheduled renewal count from two to three. Missing, malformed, and empty config yield 404 on GET, 202 on notification, 500 on `/test`, and zero webhook or cron calls.

## Gotchas

Update the descriptor and both bindings as one configuration change. Keep production credentials in Worker secrets. The harness uses the checked-in sample configuration and synthetic tokens.
