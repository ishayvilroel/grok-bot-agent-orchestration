# Hub verification GET

## Sub-features

- `GET /` echoes a single, nonempty `hub.challenge` with status 200 when `hub.mode` is `subscribe` or `unsubscribe` and `hub.topic` exactly matches a configured channel's YouTube feed.
- A plain GET, unsupported mode, missing or duplicated required parameter, empty challenge, or unknown topic gets 404. The config scenario also checks the unknown topic.

## How to get to it (user POV)

The WebSub hub sends its challenge to the Worker callback when a subscription is opened or closed. An ordinary callback visit is a plain GET.

## Driving it with drive.mjs

Preconditions: Run from the repository root with the shipped example channels.

```sh
node verification/verify-grok-bot-websub-relay/drive.mjs hub-verification
```

Observed result. Subscribe and unsubscribe return 200 with `demo-challenge`, `text/plain; charset=utf-8`, and `nosniff`. Plain GET, an unsupported mode, an empty challenge, and a duplicate topic return 404. The scenario observes zero forwarded calls.

## Gotchas

The topic comparison uses the complete feed URL. The channel ID alone cannot satisfy `hub.topic`.
