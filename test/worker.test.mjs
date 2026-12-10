import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Console } from 'node:console';
import { createHmac } from 'node:crypto';
import { Writable } from 'node:stream';
import worker from '../relay/worker.js';

const DEMO_A = 'UCxxxxxxxxxxxxxxxxxxxxxA';
const DEMO_B = 'UCxxxxxxxxxxxxxxxxxxxxxB';
const DEMO_C = 'UCxxxxxxxxxxxxxxxxxxxxxC';
const VIDEO_A = 'A0000000000';
const VIDEO_B = 'a-b_C1234Zz';

const HUB_SUBSCRIBE_URL = 'https://pubsubhubbub.appspot.com/subscribe';
const EXAMPLE_CHANNELS = {
  demo_a: { channelId: DEMO_A, urlVar: 'DEMO_A_URL', tokenVar: 'DEMO_A_TOKEN' },
  demo_b: { channelId: DEMO_B, urlVar: 'DEMO_B_URL', tokenVar: 'DEMO_B_TOKEN' },
};
const ENV = Object.freeze({
  CHANNELS: JSON.stringify(EXAMPLE_CHANNELS),
  HUB_SECRET: 'test-hub-secret',
  DEMO_A_URL: 'https://example.invalid/grok-bot/routine-webhook/demo-a',
  DEMO_A_TOKEN: 'test-demo-a-token',
  DEMO_B_URL: 'https://example.invalid/grok-bot/routine-webhook/demo-b',
  DEMO_B_TOKEN: 'test-demo-b-token',
  CALLBACK_URL: 'https://relay.example.invalid/',
});
const EXTRA_ENV = Object.freeze({
  ...ENV,
  CHANNELS: JSON.stringify({
    ...EXAMPLE_CHANNELS,
    demo_c: { channelId: DEMO_C, urlVar: 'DEMO_C_URL', tokenVar: 'DEMO_C_TOKEN' },
  }),
  DEMO_C_URL: 'https://example.invalid/grok-bot/routine-webhook/demo-c',
  DEMO_C_TOKEN: 'test-demo-c-token',
});
const MOVED_DEMO_B_ENV = Object.freeze({
  ...ENV,
  CHANNELS: JSON.stringify({
    ...EXAMPLE_CHANNELS,
    demo_b: { channelId: DEMO_B, urlVar: '_movedUrl', tokenVar: '_movedToken' },
  }),
  _movedUrl: 'https://example.invalid/grok-bot/routine-webhook/demo-b-moved',
  _movedToken: 'test-moved-demo-b-token',
});
const SECRET_VALUES = [
  ENV.HUB_SECRET,
  ENV.DEMO_A_TOKEN,
  ENV.DEMO_B_TOKEN,
  EXTRA_ENV.DEMO_C_TOKEN,
  MOVED_DEMO_B_ENV._movedToken,
];

const topicUrl = (channelId) => `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${channelId}`;

let fetchCalls;
let fetchStatus;
let logs;
const realFetch = globalThis.fetch;
const realConsole = globalThis.console;

beforeEach(() => {
  fetchCalls = [];
  fetchStatus = 200;
  logs = [];
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url: String(url), init });
    return new Response(null, { status: fetchStatus });
  };
  const logOutput = new Writable({
    write(chunk, encoding, callback) {
      logs.push(chunk.toString());
      callback();
    },
  });
  globalThis.console = new Console(logOutput);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.console = realConsole;
  const sentMacs = fetchCalls
    .map((c) => parseRelaySignature(new Headers(c.init?.headers).get('x-relay-signature'))?.v1)
    .filter(Boolean);
  for (const line of logs) {
    for (const secret of SECRET_VALUES) assert.ok(!line.includes(secret), `secret leaked in log: ${line}`);
    for (const mac of sentMacs) assert.ok(!line.includes(mac), `signature leaked in log: ${line}`);
    assert.ok(!/bearer|authorization/i.test(line), `auth header leaked in log: ${line}`);
  }
});

// ---------- helpers ----------

const sign = (body, secret = ENV.HUB_SECRET) => createHmac('sha1', secret).update(body).digest('hex');

const RELAY_SIG_RE = /^t=(\d+),v1=([0-9a-f]{64})$/;

// Parses `t=<int>,v1=<64 lowercase hex>`; returns null if the header does not match exactly.
function parseRelaySignature(header) {
  const m = typeof header === 'string' ? RELAY_SIG_RE.exec(header) : null;
  return m ? { t: Number.parseInt(m[1], 10), v1: m[2] } : null;
}

function entry(videoId, channelId) {
  return `<entry>
    <id>yt:video:${videoId}</id>
    <yt:videoId>${videoId}</yt:videoId>
    <yt:channelId>${channelId}</yt:channelId>
    <title>Some title &amp; more</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=${videoId}"/>
    <author><name>Someone</name><uri>https://www.youtube.com/channel/${channelId}</uri></author>
    <published>2026-11-30T10:00:00+00:00</published>
    <updated>2026-11-30T10:00:01+00:00</updated>
  </entry>`;
}

function deletedEntry(videoId, channelId) {
  return `<at:deleted-entry ref="yt:video:${videoId}" when="2026-11-30T10:00:00+00:00">
    <link href="https://www.youtube.com/watch?v=${videoId}"/>
    <at:by><name>Someone</name><uri>https://www.youtube.com/channel/${channelId}</uri></at:by>
  </at:deleted-entry>`;
}

function feed(...parts) {
  return `<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom" xmlns:at="http://purl.org/atompub/tombstones/1.0">
  <link rel="hub" href="https://pubsubhubbub.appspot.com"/>
  <title>YouTube video feed</title>
  <updated>2026-11-30T10:00:01+00:00</updated>
  ${parts.join('\n  ')}
</feed>`;
}

function hubPost(body, signature) {
  const headers = { 'Content-Type': 'application/atom+xml' };
  if (signature !== undefined) headers['X-Hub-Signature'] = signature;
  return new Request('https://relay.example.invalid/', { method: 'POST', headers, body });
}

function testPost(payload, signature) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const headers = { 'Content-Type': 'application/json' };
  if (signature !== undefined) headers['X-Test-Signature'] = signature;
  return new Request('https://relay.example.invalid/test', { method: 'POST', headers, body });
}

function verifyGet(params) {
  return new Request(`https://relay.example.invalid/?${new URLSearchParams(params)}`);
}

const call = (req, env = ENV) => worker.fetch(req, env, { waitUntil() {} });

function assertForward(c, url, token, videoId, channelId) {
  assert.equal(c.url, url);
  assert.equal(c.init.method, 'POST');
  const headers = new Headers(c.init.headers);
  assert.equal(headers.get('content-type'), 'application/json');

  // No bearer auth anywhere; the token is not sent in any form.
  assert.equal(headers.get('authorization'), null);
  for (const [name, value] of headers) {
    assert.ok(!/bearer/i.test(name) && !/bearer/i.test(value), `Bearer in header ${name}`);
    assert.ok(!value.includes(token), `token sent in header ${name}`);
  }
  assert.ok(!c.url.includes(token), 'token in URL');
  assert.equal(typeof c.init.body, 'string');
  assert.ok(!c.init.body.includes(token), 'token in body');

  // Body is exactly the expected JSON string.
  const body = c.init.body;
  assert.equal(body, JSON.stringify({ video_id: videoId, channel_id: channelId, source: 'websub' }));
  assert.deepEqual(Object.keys(JSON.parse(body)), ['video_id', 'channel_id', 'source']);

  // X-Relay-Signature: t=<int>,v1=<hex>, HMAC-SHA256(token, `${t}.${body}`) over the sent body string.
  const raw = headers.get('x-relay-signature');
  const sig = parseRelaySignature(raw);
  assert.ok(sig, `malformed X-Relay-Signature: ${raw}`);
  assert.equal(raw, `t=${sig.t},v1=${sig.v1}`);
  assert.ok(Number.isSafeInteger(sig.t));
  assert.ok(Math.abs(Date.now() / 1000 - sig.t) <= 60, `t=${sig.t} not near now`);
  const expected = createHmac('sha256', token).update(`${sig.t}.${body}`).digest('hex');
  assert.equal(sig.v1, expected);
  return sig;
}

const is2xx = (res) => res.status >= 200 && res.status < 300;

// ---------- GET verification ----------

test('GET subscribe + known topic returns challenge as text/plain', async () => {
  const res = await call(verifyGet({
    'hub.mode': 'subscribe', 'hub.topic': topicUrl(DEMO_A), 'hub.challenge': 'chal-123', 'hub.lease_seconds': '864000',
  }));
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-type').startsWith('text/plain'));
  assert.equal(await res.text(), 'chal-123');
});

test('GET unsubscribe + known topic returns challenge', async () => {
  const res = await call(verifyGet({
    'hub.mode': 'unsubscribe', 'hub.topic': topicUrl(DEMO_B), 'hub.challenge': 'xyz', 'hub.verify': 'async',
  }));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'xyz');
});

test('GET unknown or near-miss topic returns 404', async () => {
  const topics = [
    topicUrl('UC0000000000000000000000'),
    `${topicUrl(DEMO_A)}/`,
    `${topicUrl(DEMO_A)}&x=1`,
    topicUrl(DEMO_A).replace('https://', 'http://'),
    undefined,
  ];
  for (const topic of topics) {
    const params = { 'hub.mode': 'subscribe', 'hub.challenge': 'c' };
    if (topic) params['hub.topic'] = topic;
    assert.equal((await call(verifyGet(params))).status, 404, `topic ${topic}`);
  }
});

test('GET bad or missing hub.mode returns 404', async () => {
  for (const mode of ['denied', 'SUBSCRIBE', '', undefined]) {
    const params = { 'hub.topic': topicUrl(DEMO_A), 'hub.challenge': 'c' };
    if (mode !== undefined) params['hub.mode'] = mode;
    assert.equal((await call(verifyGet(params))).status, 404, `mode ${mode}`);
  }
});

test('GET without challenge or on another path returns 404', async () => {
  assert.equal((await call(verifyGet({ 'hub.mode': 'subscribe', 'hub.topic': topicUrl(DEMO_A) }))).status, 404);
  const other = new Request(`https://relay.example.invalid/other?${new URLSearchParams({
    'hub.mode': 'subscribe', 'hub.topic': topicUrl(DEMO_A), 'hub.challenge': 'c',
  })}`);
  assert.equal((await call(other)).status, 404);
});

test('plain GET and unsupported methods return 404', async () => {
  for (const [method, path] of [['GET', '/'], ['GET', '/test'], ['POST', '/other'], ['PUT', '/']]) {
    const res = await call(new Request(`https://relay.example.invalid${path}`, { method }));
    assert.equal(res.status, 404);
  }
  assert.equal(fetchCalls.length, 0);
});

// ---------- POST / (hub notifications) ----------

test('POST / valid signature + demo A entry forwards to DEMO_A_URL with DEMO_A_TOKEN', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A));
  const res = await call(hubPost(body, `sha1=${sign(body)}`));
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_A_URL, ENV.DEMO_A_TOKEN, VIDEO_A, DEMO_A);
  assert.ok(logs.some((line) => line.includes(`forward channel=${DEMO_A} video=${VIDEO_A}`)));
});

test('POST / valid signature + demo B entry forwards to DEMO_B_URL with DEMO_B_TOKEN', async () => {
  const body = feed(entry(VIDEO_B, DEMO_B));
  const res = await call(hubPost(body, `sha1=${sign(body).toUpperCase()}`));
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_B_URL, ENV.DEMO_B_TOKEN, VIDEO_B, DEMO_B);
});

test('POST / forwards with the binding names selected by CHANNELS', async () => {
  const body = feed(entry(VIDEO_A, DEMO_B));
  const res = await call(hubPost(body, `sha1=${sign(body)}`), MOVED_DEMO_B_ENV);
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], MOVED_DEMO_B_ENV._movedUrl, MOVED_DEMO_B_ENV._movedToken, VIDEO_A, DEMO_B);
});

test('POST / valid signature + DEMO_B entry forwards to DEMO_B_URL with only DEMO_B_TOKEN verifying', async () => {
  const body = feed(entry(VIDEO_A, DEMO_B));
  const res = await call(hubPost(body, `sha1=${sign(body)}`));
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 1);
  const forward = fetchCalls[0];
  const sig = assertForward(forward, ENV.DEMO_B_URL, ENV.DEMO_B_TOKEN, VIDEO_A, DEMO_B);
  for (const token of [ENV.DEMO_A_TOKEN, MOVED_DEMO_B_ENV._movedToken, EXTRA_ENV.DEMO_C_TOKEN]) {
    const otherMac = createHmac('sha256', token).update(`${sig.t}.${forward.init.body}`).digest('hex');
    assert.notEqual(sig.v1, otherMac);
  }
});

test('POST / bad signature returns 2xx and forwards nothing', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A));
  const bad = [
    `sha1=${sign(body, 'wrong-secret')}`,
    `sha1=${sign(body).slice(0, -2)}`,
    `sha1=${sign(body).slice(0, -1)}g`,
    `sha1=${sign(body).slice(0, -1)}`,
    sign(body),
    `sha256=${sign(body)}`,
    'sha1=',
  ];
  for (const signature of bad) {
    const res = await call(hubPost(body, signature));
    assert.equal(res.status, 202, signature);
  }
  assert.equal(fetchCalls.length, 0);
});

test('POST / missing signature returns 2xx and forwards nothing', async () => {
  const res = await call(hubPost(feed(entry(VIDEO_A, DEMO_A))));
  assert.equal(res.status, 202);
  assert.equal(fetchCalls.length, 0);
});

test('POST / with HUB_SECRET unset drops even a signed body', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A));
  const res = await call(hubPost(body, `sha1=${sign(body)}`), { ...ENV, HUB_SECRET: undefined });
  assert.equal(res.status, 202);
  assert.equal(fetchCalls.length, 0);
});

test('POST / Content-Length > 64 KiB returns 202 without reading the body', async () => {
  let pulled = false;
  const stream = new ReadableStream({
    pull(controller) {
      pulled = true;
      controller.enqueue(new TextEncoder().encode('x'));
      controller.close();
    },
  }, { highWaterMark: 0 });
  const req = new Request('https://relay.example.invalid/', {
    method: 'POST',
    headers: { 'Content-Length': '65537', 'X-Hub-Signature': 'sha1=00' },
    body: stream,
    duplex: 'half',
  });
  assert.equal(req.headers.get('content-length'), '65537');
  const res = await call(req);
  assert.equal(res.status, 202);
  assert.equal(pulled, false);
  assert.equal(fetchCalls.length, 0);
});

test('POST / streamed body > 64 KiB (no Content-Length, valid signature) returns 202, no forward', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A), `<!-- ${'p'.repeat(70000)} -->`);
  assert.ok(Buffer.byteLength(body) > 65536);
  const req = hubPost(body, `sha1=${sign(body)}`);
  assert.equal(req.headers.get('content-length'), null);
  const res = await call(req);
  assert.equal(res.status, 202);
  assert.equal(fetchCalls.length, 0);
});

test('POST / body of exactly 64 KiB is still accepted', async () => {
  const base = feed(entry(VIDEO_A, DEMO_A), '<!--  -->');
  const body = base.replace('<!--  -->', `<!-- ${'p'.repeat(65536 - Buffer.byteLength(base))} -->`);
  assert.equal(Buffer.byteLength(body), 65536);
  const res = await call(hubPost(body, `sha1=${sign(body)}`));
  assert.equal(res.status, 204);
  assert.equal(fetchCalls.length, 1);
});

test('POST / deleted-entry only returns 2xx and forwards nothing', async () => {
  for (const body of [
    feed(deletedEntry(VIDEO_A, DEMO_A)),
    feed(`<at:deleted-entry ref="yt:video:${VIDEO_A}" when="2026-11-30T10:00:00+00:00"/>`),
    feed(`<deleted-entry xmlns="http://purl.org/atompub/tombstones/1.0" ref="yt:video:${VIDEO_A}"><yt:videoId>${VIDEO_A}</yt:videoId><yt:channelId>${DEMO_A}</yt:channelId></deleted-entry>`),
  ]) {
    const res = await call(hubPost(body, `sha1=${sign(body)}`));
    assert.ok(is2xx(res));
  }
  assert.equal(fetchCalls.length, 0);
});

test('POST / deleted-entry next to a valid entry forwards only the valid entry', async () => {
  const body = feed(deletedEntry(VIDEO_B, DEMO_B), entry(VIDEO_A, DEMO_A));
  const res = await call(hubPost(body, `sha1=${sign(body)}`));
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_A_URL, ENV.DEMO_A_TOKEN, VIDEO_A, DEMO_A);
});

test('POST / bad yt:videoId returns 2xx and forwards nothing', async () => {
  for (const videoId of ['A000000000', 'A00000000000', 'A000000000!', 'A00000&amp;', '']) {
    const body = feed(entry(videoId, DEMO_A));
    const res = await call(hubPost(body, `sha1=${sign(body)}`));
    assert.ok(is2xx(res), videoId);
  }
  assert.equal(fetchCalls.length, 0);
});

test('POST / unknown yt:channelId returns 2xx and forwards nothing', async () => {
  for (const channelId of ['UC0000000000000000000000', `${DEMO_A}x`, '__proto__', 'constructor']) {
    const body = feed(entry(VIDEO_A, channelId));
    const res = await call(hubPost(body, `sha1=${sign(body)}`));
    assert.ok(is2xx(res), channelId);
  }
  assert.equal(fetchCalls.length, 0);
});

test('POST / two valid entries forward once each', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A), entry(VIDEO_B, DEMO_B));
  const res = await call(hubPost(body, `sha1=${sign(body)}`));
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 2);
  const byUrl = Object.fromEntries(fetchCalls.map((c) => [c.url, c]));
  assertForward(byUrl[ENV.DEMO_A_URL], ENV.DEMO_A_URL, ENV.DEMO_A_TOKEN, VIDEO_A, DEMO_A);
  assertForward(byUrl[ENV.DEMO_B_URL], ENV.DEMO_B_URL, ENV.DEMO_B_TOKEN, VIDEO_B, DEMO_B);
});

test('POST / two valid entries for the same channel + invalid ones forward only the valid ones', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A), entry('short', DEMO_A), entry(VIDEO_B, DEMO_A), entry(VIDEO_A, 'UCnope'));
  const res = await call(hubPost(body, `sha1=${sign(body)}`));
  assert.ok(is2xx(res));
  assert.deepEqual(fetchCalls.map((c) => JSON.parse(c.init.body).video_id).sort(), [VIDEO_A, VIDEO_B].sort());
  assert.ok(fetchCalls.every((c) => c.url === ENV.DEMO_A_URL));
});

test('GET / verification accepts a percent-encoded topic', async () => {
  const res = await call(new Request(`https://relay.example.invalid/?hub.mode=subscribe&hub.topic=${encodeURIComponent(topicUrl(DEMO_B))}&hub.challenge=abc123`));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'abc123');
});

test('GET / subscribe verification accepts the second configured topic', async () => {
  const res = await call(verifyGet({
    'hub.mode': 'subscribe', 'hub.topic': topicUrl(DEMO_B), 'hub.challenge': 'abc123',
  }));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'abc123');
});

test('POST / forward signature uses Unix seconds from Date.now() and differs per channel token', async () => {
  const started = Math.floor(Date.now() / 1000);
  const body = feed(entry(VIDEO_A, DEMO_A), entry(VIDEO_A, DEMO_B));
  assert.ok(is2xx(await call(hubPost(body, `sha1=${sign(body)}`))));
  const finished = Math.floor(Date.now() / 1000);
  assert.equal(fetchCalls.length, 2);
  const byUrl = Object.fromEntries(fetchCalls.map((c) => [c.url, c]));
  const demoACall = byUrl[ENV.DEMO_A_URL];
  const demoA = assertForward(demoACall, ENV.DEMO_A_URL, ENV.DEMO_A_TOKEN, VIDEO_A, DEMO_A);
  const demoB = assertForward(byUrl[ENV.DEMO_B_URL], ENV.DEMO_B_URL, ENV.DEMO_B_TOKEN, VIDEO_A, DEMO_B);
  assert.ok(demoA.t >= started && demoA.t <= finished);
  assert.ok(demoB.t >= started && demoB.t <= finished);
  const otherMac = createHmac('sha256', ENV.DEMO_B_TOKEN).update(`${demoA.t}.${demoACall.init.body}`).digest('hex');
  assert.notEqual(demoA.v1, otherMac);
});

test('POST / downstream failure (error status or throw) still returns 2xx to the hub', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A));
  fetchStatus = 500;
  assert.ok(is2xx(await call(hubPost(body, `sha1=${sign(body)}`))));
  globalThis.fetch = async () => { throw new TypeError('network down'); };
  assert.ok(is2xx(await call(hubPost(body, `sha1=${sign(body)}`))));
});

test('POST / missing channel URL or token skips that entry only', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A), entry(VIDEO_B, DEMO_B));
  const res = await call(hubPost(body, `sha1=${sign(body)}`), { ...ENV, DEMO_A_TOKEN: '' });
  assert.ok(is2xx(res));
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, ENV.DEMO_B_URL);
});

// ---------- POST /test ----------

test('POST /test with sha1= prefix forwards and returns 2xx', async () => {
  const body = JSON.stringify({ channel_id: DEMO_A, video_id: VIDEO_A, extra: 'ignored' });
  const res = await call(testPost(body, `sha1=${sign(body)}`));
  assert.equal(res.status, 204);
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_A_URL, ENV.DEMO_A_TOKEN, VIDEO_A, DEMO_A);
});

test('POST /test without sha1= prefix forwards and returns 2xx', async () => {
  const body = JSON.stringify({ channel_id: DEMO_B, video_id: VIDEO_B });
  const res = await call(testPost(body, sign(body)));
  assert.equal(res.status, 204);
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_B_URL, ENV.DEMO_B_TOKEN, VIDEO_B, DEMO_B);
});

test('POST /test uses the binding names selected by CHANNELS', async () => {
  const body = JSON.stringify({ channel_id: DEMO_B, video_id: VIDEO_A });
  const res = await call(testPost(body, sign(body)), MOVED_DEMO_B_ENV);
  assert.equal(res.status, 204);
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], MOVED_DEMO_B_ENV._movedUrl, MOVED_DEMO_B_ENV._movedToken, VIDEO_A, DEMO_B);
});

test('POST /test for demo B routes to demo B with the prefix present', async () => {
  const body = JSON.stringify({ channel_id: DEMO_B, video_id: VIDEO_A });
  const res = await call(testPost(body, `sha1=${sign(body)}`));
  assert.equal(res.status, 204);
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_B_URL, ENV.DEMO_B_TOKEN, VIDEO_A, DEMO_B);
});

test('POST /test bad or missing signature returns 401, no forward', async () => {
  const body = JSON.stringify({ channel_id: DEMO_A, video_id: VIDEO_A });
  for (const signature of [undefined, '', sign(body, 'wrong'), `sha1=${sign(body, 'wrong')}`, 'zz'.repeat(20)]) {
    assert.equal((await call(testPost(body, signature))).status, 401, String(signature));
  }
  assert.equal(fetchCalls.length, 0);
});

test('POST /test invalid JSON or ids returns 400, no forward', async () => {
  for (const body of [
    'not json',
    'null',
    JSON.stringify({ channel_id: DEMO_A }),
    JSON.stringify({ channel_id: DEMO_A, video_id: 'short' }),
    JSON.stringify({ channel_id: 'UCnope', video_id: VIDEO_A }),
    JSON.stringify({ channel_id: DEMO_A, video_id: 12345678901 }),
  ]) {
    assert.equal((await call(testPost(body, sign(body)))).status, 400, body);
  }
  assert.equal(fetchCalls.length, 0);
});

test('POST /test with a near-miss DEMO_B channel id returns 400, no forward', async () => {
  const body = JSON.stringify({ channel_id: `${DEMO_B.slice(0, -1)}C`, video_id: VIDEO_A });
  const res = await call(testPost(body, sign(body)));
  assert.equal(res.status, 400);
  assert.equal(fetchCalls.length, 0);
});

test('POST /test oversized body returns 413, no forward', async () => {
  const body = JSON.stringify({ channel_id: DEMO_A, video_id: VIDEO_A, pad: 'p'.repeat(70000) });
  assert.equal((await call(testPost(body, sign(body)))).status, 413);
  assert.equal(fetchCalls.length, 0);
});

test('POST /test downstream failure returns 502', async () => {
  const body = JSON.stringify({ channel_id: DEMO_A, video_id: VIDEO_A });
  fetchStatus = 503;
  assert.equal((await call(testPost(body, sign(body)))).status, 502);
  globalThis.fetch = async () => { throw new TypeError('network down'); };
  assert.equal((await call(testPost(body, sign(body)))).status, 502);
});

test('POST /test with channel URL/token unset returns 500, no forward', async () => {
  const body = JSON.stringify({ channel_id: DEMO_B, video_id: VIDEO_A });
  for (const binding of [{ DEMO_B_URL: '' }, { DEMO_B_TOKEN: undefined }, { DEMO_B_TOKEN: {} }]) {
    assert.equal((await call(testPost(body, sign(body)), { ...ENV, ...binding })).status, 500);
  }
  assert.equal(fetchCalls.length, 0);
});

// ---------- scheduled ----------

async function runScheduled(env) {
  const pending = [];
  await worker.scheduled({ cron: '0 3 * * *', scheduledTime: Date.now() }, env, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
}

test('scheduled posts one form-encoded subscribe per channel to the hub', async () => {
  fetchStatus = 202;
  await runScheduled(ENV);
  assert.equal(fetchCalls.length, 2);
  const topics = [];
  for (const c of fetchCalls) {
    assert.equal(c.url, HUB_SUBSCRIBE_URL);
    assert.equal(c.init.method, 'POST');
    assert.equal(new Headers(c.init.headers).get('content-type'), 'application/x-www-form-urlencoded');
    const form = new URLSearchParams(c.init.body);
    assert.equal(form.get('hub.mode'), 'subscribe');
    assert.equal(form.get('hub.callback'), ENV.CALLBACK_URL);
    assert.equal(form.get('hub.secret'), ENV.HUB_SECRET);
    assert.equal(form.get('hub.lease_seconds'), '864000');
    assert.equal(form.get('hub.verify'), 'async');
    topics.push(form.get('hub.topic'));
  }
  assert.deepEqual(topics.sort(), [topicUrl(DEMO_A), topicUrl(DEMO_B)].sort());
  assert.ok(logs.some((l) => l.includes('status=202')));
});

test('scheduled skips without CALLBACK_URL or HUB_SECRET and does not throw', async () => {
  await runScheduled({ ...ENV, CALLBACK_URL: '' });
  await runScheduled({ ...ENV, HUB_SECRET: undefined });
  assert.equal(fetchCalls.length, 0);
});

test('scheduled survives a hub network error', async () => {
  globalThis.fetch = async () => { throw new TypeError('network down'); };
  await runScheduled(ENV);
});

// ---------- signature and parser edge cases ----------

test('POST /test accepts mixed-case hex signatures and rejects malformed hex', async () => {
  const body = JSON.stringify({ channel_id: DEMO_A, video_id: VIDEO_A });
  const hex = sign(body);
  const mixedCase = hex.slice(0, 20).toUpperCase() + hex.slice(20);
  assert.equal((await call(testPost(body, mixedCase))).status, 204);
  for (const bad of ['', 'a', 'abc', 'zz', `0x${hex}`, `sha1= ${hex}`, `${hex.slice(0, 20)} ${hex.slice(21)}`]) {
    assert.equal((await call(testPost(body, bad))).status, 401, bad);
  }
  assert.equal(fetchCalls.length, 1);
});

test('POST / rejects signatures with a different digest or length', async () => {
  const body = feed(entry(VIDEO_A, DEMO_A));
  const hex = sign(body);
  const wrongDigit = hex.at(-1) === '0' ? '1' : '0';
  for (const bad of [`${hex.slice(0, -1)}${wrongDigit}`, `${hex}00`]) {
    assert.equal((await call(hubPost(body, `sha1=${bad}`))).status, 202);
  }
  assert.equal((await call(hubPost(body, `sha1=${hex}`))).status, 204);
  assert.equal(fetchCalls.length, 1);
});

test('POST / extracts only IDs and ignores entries inside comments', async () => {
  const body = feed(`<!-- ${entry(VIDEO_B, DEMO_B)} -->`, entry(VIDEO_A, DEMO_A));
  assert.equal((await call(hubPost(body, `sha1=${sign(body)}`))).status, 204);
  assert.equal(fetchCalls.length, 1);
  assertForward(fetchCalls[0], ENV.DEMO_A_URL, ENV.DEMO_A_TOKEN, VIDEO_A, DEMO_A);
});

test('POST / skips invalid UTF-8 and duplicate ID tags', async () => {
  const duplicateId = entry(VIDEO_A, DEMO_A).replace('</entry>', `<yt:videoId>${VIDEO_A}</yt:videoId></entry>`);
  const duplicateChannel = entry(VIDEO_B, DEMO_B).replace('</entry>', `<yt:channelId>${DEMO_B}</yt:channelId></entry>`);
  const body = feed(duplicateId, duplicateChannel);
  const invalidUtf8 = Buffer.from([0xc3, 0x28]);
  for (const input of [body, invalidUtf8]) {
    assert.equal((await call(hubPost(input, `sha1=${sign(input)}`))).status, 204);
  }
  assert.equal(fetchCalls.length, 0);
});

// ---------- channel configuration ----------

test('a third channel works through GET, both POST routes and cron by changing only configuration', async () => {
  const verification = verifyGet({ 'hub.mode': 'subscribe', 'hub.topic': topicUrl(DEMO_C), 'hub.challenge': 'demo-c' });
  const xml = feed(entry(VIDEO_A, DEMO_C));
  const json = JSON.stringify({ channel_id: DEMO_C, video_id: VIDEO_A });
  assert.equal((await call(verification)).status, 404);
  assert.equal((await call(hubPost(xml, `sha1=${sign(xml)}`))).status, 204);
  assert.equal((await call(testPost(json, sign(json)))).status, 400);
  assert.equal(fetchCalls.length, 0);

  const verified = await call(verification, EXTRA_ENV);
  assert.equal(verified.status, 200);
  assert.equal(await verified.text(), 'demo-c');
  assert.equal((await call(hubPost(xml, `sha1=${sign(xml)}`), EXTRA_ENV)).status, 204);
  assert.equal((await call(testPost(json, sign(json)), EXTRA_ENV)).status, 204);
  assert.equal(fetchCalls.length, 2);
  for (const outbound of fetchCalls) {
    assertForward(outbound, EXTRA_ENV.DEMO_C_URL, EXTRA_ENV.DEMO_C_TOKEN, VIDEO_A, DEMO_C);
  }

  await runScheduled(EXTRA_ENV);
  const renewals = fetchCalls.slice(2);
  assert.ok(renewals.every((outbound) => outbound.url === HUB_SUBSCRIBE_URL));
  assert.deepEqual(
    renewals.map((outbound) => new URLSearchParams(outbound.init.body).get('hub.topic')).sort(),
    [topicUrl(DEMO_A), topicUrl(DEMO_B), topicUrl(DEMO_C)].sort(),
  );
});

async function assertUnavailableChannels(env) {
  const verification = verifyGet({ 'hub.mode': 'subscribe', 'hub.topic': topicUrl(DEMO_A), 'hub.challenge': 'demo-a' });
  const xml = feed(entry(VIDEO_A, DEMO_A));
  const json = JSON.stringify({ channel_id: DEMO_A, video_id: VIDEO_A });
  assert.equal((await call(verification, env)).status, 404);
  assert.equal((await call(hubPost(xml, `sha1=${sign(xml)}`), env)).status, 202);
  assert.equal((await call(testPost(json), env)).status, 401);
  const result = await call(testPost(json, sign(json)), env);
  assert.equal(result.status, 500);
  assert.equal(await result.text(), 'channel configuration unavailable\n');
  await runScheduled(env);
  assert.equal(fetchCalls.length, 0);
}

test('missing CHANNELS fails safely through every entry point', async () => {
  const env = { ...ENV };
  delete env.CHANNELS;
  await assertUnavailableChannels(env);
});

test('malformed or empty CHANNELS fails safely through every entry point', async () => {
  for (const config of ['{', 'null', '[]', '{}', EXAMPLE_CHANNELS]) {
    await assertUnavailableChannels({ ...ENV, CHANNELS: config });
  }
});

test('one invalid channel disables incomplete configuration instead of partially routing it', async () => {
  for (const descriptor of [
    null,
    { ...EXAMPLE_CHANNELS.demo_b, channelId: DEMO_A },
    { ...EXAMPLE_CHANNELS.demo_b, channelId: 'not-a-channel' },
    { ...EXAMPLE_CHANNELS.demo_b, tokenVar: undefined },
    { ...EXAMPLE_CHANNELS.demo_b, tokenVar: 'HUB_SECRET' },
    { ...EXAMPLE_CHANNELS.demo_b, urlVar: EXAMPLE_CHANNELS.demo_b.tokenVar },
  ]) {
    const CHANNELS = JSON.stringify({ ...EXAMPLE_CHANNELS, demo_b: descriptor });
    await assertUnavailableChannels({ ...ENV, CHANNELS });
  }
});
