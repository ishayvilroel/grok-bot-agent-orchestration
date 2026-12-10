# Relay feature map

Run from the repository root with Node.js 22 or later and the example [relay configuration](../../../relay/wrangler.toml). Start with the [verification skill](../SKILL.md) for the full command and its evidence files. Each single-feature command runs Doctor first and reports its results to the terminal. The full run writes persistent evidence under [verification/evidence/latest/](../../evidence/latest/).

| Feature | Entry point | Observable result |
| --- | --- | --- |
| [Hub verification GET](hub-verification.md) | `GET /` | Exact challenge echo for a supported mode and topic. Invalid requests get 404. |
| [Signed notification forwarding](signed-notification.md) | `POST /` | Verified Atom entries reach the configured Grok Bot routine webhooks with individually signed JSON. |
| [Signature rejection](signature-rejection.md) | `POST /`, `POST /test` | Invalid signatures result in zero outbound calls. The hub route returns 202 and the manual route returns 401. |
| [Cron lease renewal](cron-renewal.md) | `scheduled` | Every configured channel gets a form-encoded subscription request with a fresh lease. |
| [Manual test endpoint](test-endpoint.md) | `POST /test` | A signed manual request exercises the same forward path and distinguishes success from error cases. |
| [Config-driven channels](config-channels.md) | `CHANNELS`, `fetch`, `scheduled` | Two example channels run from a single configuration source. A third works via config and unusable config fails closed. |

## Relay requirements

- The channel schema, placeholder callback and targets, and URL/token bindings are mapped in [Config-driven channels](config-channels.md). The example deployment has a single `CHANNELS` list in [wrangler.toml](../../../relay/wrangler.toml).
- The HTTP behavior and external effects are covered by the individual feature files above. The signature and renewal scenarios independently check the HMAC and the hub form fields.
- The `grok-bot-websub-relay` Worker uses `main = "worker.js"` relative to its Wrangler file. The cron and secret setup are documented in [Cron lease renewal](cron-renewal.md) and [Config-driven channels](config-channels.md).
- The dependency-free [Worker tests](../../../test/worker.test.mjs) run with `node --test` from the repository root and cover the preserved route behavior, unknown and extra channels, and missing or invalid configuration.
