# Grok Bot agent orchestration

This repository shows how Grok Bot routines connect YouTube events to a multi-agent workflow. A dependency-free Cloudflare Worker verifies incoming WebSub notifications and routes each upload to its configured routine. Eight skills define how the coding bot scopes work, selects an agent, hands off context, and verifies the result.

In daily use, a manager bot on Grok Bot coordinates specialized bots and coding agents. The relay wakes the relevant Grok Bot routine when a monitored channel uploads a video. When a task calls for code, the coding bot follows the written operating rules in this repository.

## Architecture

```mermaid
flowchart LR
    YT["YouTube"] --> HUB["WebSub hub (pubsubhubbub.appspot.com)"]
    HUB --> WORKER["Cloudflare Worker (challenge and HMAC verification)"]
    WORKER --> ROUTINES["Grok Bot routine webhooks"]
    ROUTINES --> BOTS["Manager and specialist bots"]
    BOTS --> CODING["Coding bot follows the skills"]
    CODING --> AGENTS["Codex CLI / Claude Code / Grok Build / GitHub Copilot CLI"]
```

The live demo's callback returns **404** for a plain GET by design. It responds to WebSub verification GETs and processes signed notifications. [Live demo](https://yt-websub-relay.ishayvilroel.workers.dev)

## Set up the relay

You need a Cloudflare account with Workers enabled, the Wrangler CLI, the YouTube channel IDs you want to subscribe to, and the target Grok Bot routine webhooks and their signing keys. The examples use Bash, curl, and OpenSSL. Use Node.js 22 or later for local checks.

The `CHANNELS` JSON string under `[vars]` defines the two example channels. Each entry has a key such as `demo_a`, a `channelId`, a webhook URL binding (`urlVar`), and a signing key binding (`tokenVar`). Replace the example channel IDs, target URLs, and `CALLBACK_URL` with your deployment values. Adding a channel requires only a new entry and its two bindings. [Wrangler configuration](relay/wrangler.toml)

The example Worker name is `grok-bot-websub-relay`. Choose an unused Worker name in your account before deploying to avoid overwriting an existing Worker.

From the repository root, enter the relay directory, sign in to Cloudflare if needed, and set the secrets when Wrangler prompts for them. Use a generated random value for `HUB_SECRET` and the corresponding routine signing key for each channel token.

```sh
cd relay
wrangler login
wrangler secret put HUB_SECRET
wrangler secret put DEMO_A_TOKEN
wrangler secret put DEMO_B_TOKEN
wrangler deploy
```

### Subscribe a channel

Run this Bash example with your callback and channel ID to start a subscription immediately. Enter the same `HUB_SECRET` you set in Wrangler. Repeat for each channel you want to subscribe to before the first scheduled renewal.

```bash
callback_url='https://grok-bot-websub-relay.<your-subdomain>.workers.dev/'
channel_id='UCxxxxxxxxxxxxxxxxxxxxxA'
read -rsp 'Hub secret: ' hub_secret
printf '\n'

curl -i https://pubsubhubbub.appspot.com/subscribe \
  --data-urlencode 'hub.mode=subscribe' \
  --data-urlencode "hub.topic=https://www.youtube.com/xml/feeds/videos.xml?channel_id=$channel_id" \
  --data-urlencode "hub.callback=$callback_url" \
  --data-urlencode "hub.secret=$hub_secret" \
  --data-urlencode 'hub.lease_seconds=864000' \
  --data-urlencode 'hub.verify=async'
```

The hub returns **202** when it accepts the subscription request, then sends a verification GET to the callback. The Worker echoes the challenge for an exact configured topic with a supported mode. The scheduled handler runs daily at **03:00 UTC** and requests a fresh ten-day lease for each configured channel.

### Exercise the forward path

`POST /test` forwards a sample video event without waiting for an upload. It authenticates the exact JSON bytes with `X-Test-Signature`, an HMAC-SHA1 keyed by `HUB_SECRET`, and returns **204** on successful delivery. This Bash example uses the variables from the subscription command and calls your configured routine.

```bash
body=$(printf '{"channel_id":"%s","video_id":"AbCdEf12345"}' "$channel_id")
signature=$(printf '%s' "$body" | openssl dgst -sha1 -hmac "$hub_secret" -r | cut -d ' ' -f 1)
curl -i "${callback_url%/}/test" \
  --header 'Content-Type: application/json' \
  --header "X-Test-Signature: $signature" \
  --data-binary "$body"
```

### Security

The Worker verifies the hub's `X-Hub-Signature` over the raw body before parsing it and compares signature bytes in constant time. Each forwarded JSON payload carries a timestamped HMAC-SHA256 in `X-Relay-Signature`. The channel token stays in the Worker as the signing key. Set deployed secrets with `wrangler secret put`. Git ignores local `.dev.vars` files. [Relay protocol and status codes](relay/README.md)

## Skills

| Skill | What it does | When to use it |
| --- | --- | --- |
| [Code grill before build](skills/code-grill-before-build/SKILL.md) | Resolves implementation blockers and locks the brief. | Before a code change. |
| [Coding agent prompt quality](skills/coding-agent-prompt-quality/SKILL.md) | Turns decisions into a self-contained brief with acceptance checks. | Before dispatching a build or follow-up. |
| [Coding agent order and failover](skills/coding-agent-order-and-failover/SKILL.md) | Selects a builder and preserves work across sessions. | When launching, splitting, or resuming work. |
| [Coding agents efficient work](skills/coding-agents-efficient-work/SKILL.md) | Sets rules for event-driven waiting and bounded review. | When requesting or coordinating agent work. |
| [Coding agent verification rules](skills/coding-agent-verification-rules/SKILL.md) | Requires end-to-end evidence, independent review, and regression checks. | From task definition through delivery. |
| [Create verification skill](skills/create-verification-skill/SKILL.md) | Builds a project-local feature map and verification harness. | When preparing or updating proof of a feature. |
| [Multi-agent brainstorm](skills/multi-agent-brainstorm/SKILL.md) | Runs independent answers, cross-review, and revisions. | For a design question or an edge-case review. |
| [Astra challenge review](skills/astra-challenge-review/SKILL.md) | Uses a read-only Astra session to challenge a proposal and verify findings. | For a focused review of a plan, document, or idea. |

## Test and verify

From the repository root on Node.js 22 or later, run the test suite and the verification skill. Both use synthetic credentials and stub calls to the hub and webhook targets. The verification run records the HTTP responses, signed forwards, and cron renewals. [Verification skill](verification/verify-grok-bot-websub-relay/SKILL.md) · [Example evidence](verification/evidence/latest/run.txt)

```sh
node --test
node verification/verify-grok-bot-websub-relay/drive.mjs
```

GitHub Actions runs the same test suite on Node.js 22 for pushes and pull requests. [CI workflow](.github/workflows/ci.yml)

## License

The repository is available under the MIT license. The adapted pstack verification skill carries its upstream MIT notice. [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
