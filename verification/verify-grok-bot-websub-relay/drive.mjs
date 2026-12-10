#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';

const wranglerFile = new URL('../../relay/wrangler.toml', import.meta.url);
const evidenceDir = new URL('../evidence/latest/', import.meta.url);
const relayUrl = 'https://relay.example.invalid/';
const hubUrl = 'https://pubsubhubbub.appspot.com/subscribe';
const hubSecret = 'test-hub-secret';
const videoA = 'demoVideo01';
const videoB = 'demoVideo02';
const unknownChannelId = 'UCxxxxxxxxxxxxxxxxxxxxxZ';
const bodyOverLimit = 'x'.repeat(65537);

const digest = (algorithm, key, body) => createHmac(algorithm, key).update(body).digest('hex');
const topic = (id) => `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${id}`;
const entry = (id, video) => `<entry><yt:channelId>${id}</yt:channelId><yt:videoId>${video}</yt:videoId></entry>`;
const feed = (...entries) => `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:at="http://purl.org/atompub/tombstones/1.0">${entries.join('')}</feed>`;
const testBody = (id, video) => JSON.stringify({ channel_id: id, video_id: video });
const sign = (body) => digest('sha1', hubSecret, body);

async function doctor() {
  assert(Number(process.versions.node.split('.')[0]) >= 22, 'Node.js 22 or newer is required');
  const { default: worker, parseChannels } = await import('../../relay/worker.js');
  assert.equal(typeof worker.fetch, 'function');
  assert.equal(typeof worker.scheduled, 'function');

  const toml = await readFile(wranglerFile, 'utf8');
  const vars = /^\[vars\][^\S\r\n]*\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(toml)?.[1];
  assert(vars, 'Expected a [vars] section in relay/wrangler.toml');
  const values = new Map(
    [...vars.matchAll(/^([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(?:'([^']*)'|("(?:[^"\\]|\\.)*"))[ \t]*$/gm)]
      .map(([, name, literal, quoted]) => [name, literal ?? JSON.parse(quoted)]),
  );
  const rawChannels = values.get('CHANNELS');
  const parsed = parseChannels(rawChannels);
  assert(parsed instanceof Map && parsed.size >= 2, 'Expected at least two example channels in CHANNELS');

  const callback = values.get('CALLBACK_URL');
  assert(callback === 'https://grok-bot-websub-relay.<your-subdomain>.workers.dev/', 'Use the example CALLBACK_URL');
  const cron = /^crons[ \t]*=[ \t]*\["([^"]+)"\][ \t]*$/m.exec(toml)?.[1];
  assert.equal(cron, '0 3 * * *', 'Expected the daily renewal trigger in relay/wrangler.toml');

  const channels = new Map();
  const env = { CHANNELS: rawChannels, CALLBACK_URL: callback, HUB_SECRET: hubSecret };
  for (const [id, { urlVar, tokenVar }] of parsed) {
    const url = values.get(urlVar);
    assert(/^UCx{21}[A-Y]$/.test(id), 'Use synthetic channel IDs in CHANNELS');
    assert(typeof url === 'string' && /^https:\/\/example\.invalid\//.test(url), 'Use example.invalid targets');
    const token = `test-${tokenVar.toLowerCase()}-secret`;
    channels.set(id, { id, url, token, urlVar, tokenVar });
    env[urlVar] = url;
    env[tokenVar] = token;
  }
  assert.equal(new Set([...channels.values()].map(({ url }) => url)).size, channels.size, 'Use one example URL per channel');
  const message = `Doctor: Node ${process.version}, Worker entry points imported, CHANNELS parsed (${channels.size} channels).`;
  console.log(message);
  return { worker, cron, env, channels, message };
}

function verificationRequest(id, mode = 'subscribe', challenge = 'demo-challenge') {
  const url = new URL(relayUrl);
  url.search = new URLSearchParams({
    'hub.mode': mode,
    'hub.topic': topic(id),
    'hub.challenge': challenge,
  }).toString();
  return new Request(url);
}

function notification(body, signature = `sha1=${sign(body)}`) {
  const headers = new Headers({ 'Content-Type': 'application/atom+xml' });
  if (signature !== null) headers.set('X-Hub-Signature', signature);
  return new Request(relayUrl, { method: 'POST', headers, body });
}

function manual(body, signature = sign(body)) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (signature !== null) headers.set('X-Test-Signature', signature);
  return new Request(new URL('test', relayUrl), { method: 'POST', headers, body });
}

function withExtraChannel({ env, channels }) {
  const suffix = [...'CDEFGHIJKLMNOPQRSTUVWXY'].find((letter) => !channels.has(`UC${'x'.repeat(21)}${letter}`));
  assert(suffix, 'Reserve one synthetic ID for the config-only addition');
  const extra = {
    id: `UC${'x'.repeat(21)}${suffix}`,
    url: 'https://example.invalid/grok-bot/routine-webhook/demo-extra',
    token: 'test-demo-extra-token',
    urlVar: 'DEMO_EXTRA_URL',
    tokenVar: 'DEMO_EXTRA_TOKEN',
  };
  assert(!Object.hasOwn(env, extra.urlVar) && !Object.hasOwn(env, extra.tokenVar), 'Reserve the extra-channel bindings');
  assert(![...channels.values()].some(({ url }) => url === extra.url), 'Reserve the extra-channel URL');
  const config = JSON.parse(env.CHANNELS);
  assert(!Object.hasOwn(config, 'demo_extra'), 'Reserve the extra-channel key');
  config.demo_extra = { channelId: extra.id, urlVar: extra.urlVar, tokenVar: extra.tokenVar };
  const extendedEnv = {
    ...env,
    CHANNELS: JSON.stringify(config),
    [extra.urlVar]: extra.url,
    [extra.tokenVar]: extra.token,
  };
  return { extra, extendedEnv };
}

function harness({ worker, cron, env, channels }, extra) {
  const requests = [];
  const forwards = [];
  const renewals = [];
  const routes = new Map([...channels.values(), extra].map((channel) => [channel.url, channel]));
  let operation;
  let unexpectedCalls = 0;
  let downstreamStatus = 204;

  async function externalFetch(input, init) {
    const request = new Request(input, init);
    const body = await request.text();
    const contentType = request.headers.get('content-type');
    const common = { operation, method: request.method, url: request.url, contentType };
    if (request.url === hubUrl) {
      const form = Object.fromEntries(new URLSearchParams(body));
      const hubSecretMatched = form['hub.secret'] === hubSecret;
      if (Object.hasOwn(form, 'hub.secret')) form['hub.secret'] = '[redacted]';
      renewals.push({ ...common, form, hubSecretMatched, responseStatus: 202 });
      return new Response(null, { status: 202 });
    }

    const channel = routes.get(request.url);
    if (!channel) {
      unexpectedCalls++;
      throw new Error('Unexpected external request');
    }
    const signature = request.headers.get('x-relay-signature');
    const [, timestamp, mac] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(signature ?? '') ?? [];
    const signatureVerified = Boolean(timestamp && digest('sha256', channel.token, `${timestamp}.${body}`) === mac);
    forwards.push({
      ...common,
      headers: signature === null ? {} : { 'x-relay-signature': '[redacted]' },
      relayTimestamp: timestamp === undefined ? null : Number(timestamp),
      signatureVerified,
      authorizationPresent: request.headers.has('authorization'),
      body,
      responseStatus: downstreamStatus,
    });
    return new Response(null, { status: downstreamStatus });
  }

  async function hit(label, request, status, responseBody = '', bindings = env) {
    operation = label;
    const headers = Object.fromEntries(request.headers);
    for (const name of ['x-hub-signature', 'x-test-signature']) {
      if (Object.hasOwn(headers, name)) headers[name] = '[redacted]';
    }
    const bytes = Buffer.from(await request.clone().arrayBuffer());
    const input = { method: request.method, url: request.url, headers, bodyBytes: bytes.length };
    input.body = bytes.length > 4096 ? '[omitted oversized fixture]' : bytes.toString('utf8');
    const response = await worker.fetch(request, bindings);
    const result = { status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
    assert.equal(result.status, status, label);
    assert.equal(result.body, responseBody, label);
    requests.push({ operation: label, request: input, response: result });
    return result;
  }

  async function schedule(label, bindings = env) {
    operation = label;
    const pending = [];
    await worker.scheduled({ cron, scheduledTime: Date.now() }, bindings, {
      waitUntil(promise) { pending.push(promise); },
    });
    assert.equal(pending.length, 1, 'Expected renewal work in waitUntil');
    await Promise.all(pending);
  }

  function expectForwards(from, expected) {
    const calls = forwards.slice(from);
    assert.equal(calls.length, expected.length);
    for (const [channel, video, status = 204] of expected) {
      const call = calls.find(({ url, body }) => url === channel.url && JSON.parse(body).video_id === video);
      assert(call, 'Expected a matching webhook POST');
      assert.equal(call.method, 'POST');
      assert.equal(call.contentType, 'application/json');
      assert.equal(call.responseStatus, status);
      assert.deepEqual(JSON.parse(call.body), { video_id: video, channel_id: channel.id, source: 'websub' });
      assert(Object.hasOwn(call.headers, 'x-relay-signature'));
      assert(Math.abs(Math.floor(Date.now() / 1000) - call.relayTimestamp) <= 60, 'Expected a current Unix timestamp');
      assert.equal(call.signatureVerified, true);
      assert.equal(call.authorizationPresent, false);
    }
  }

  function expectRenewals(from, expected) {
    const calls = renewals.slice(from);
    assert.deepEqual(calls.map(({ form }) => form['hub.topic']).sort(), expected.map(({ id }) => topic(id)).sort());
    for (const call of calls) {
      assert.equal(call.method, 'POST');
      assert.equal(call.contentType, 'application/x-www-form-urlencoded');
      assert.equal(call.responseStatus, 202);
      assert.equal(call.hubSecretMatched, true);
      assert.deepEqual(call.form, {
        'hub.mode': 'subscribe',
        'hub.topic': call.form['hub.topic'],
        'hub.callback': env.CALLBACK_URL,
        'hub.secret': '[redacted]',
        'hub.lease_seconds': '864000',
        'hub.verify': 'async',
      });
    }
  }

  return {
    requests, forwards, renewals, externalFetch, hit, schedule, expectForwards, expectRenewals,
    setDownstreamStatus(status) { downstreamStatus = status; },
    checkExternalCalls() { assert.equal(unexpectedCalls, 0, 'Unexpected external request'); },
  };
}

function scenarios(context, extended, driver) {
  const { channels, env, cron } = context;
  const { extra, extendedEnv } = extended;
  const { forwards, renewals, hit, schedule, expectForwards, expectRenewals, setDownstreamStatus } = driver;
  const [a, b] = channels.values();
  const validFeed = feed(entry(a.id, videoA));
  const validJson = testBody(a.id, videoA);

  return new Map([
    ['hub-verification', async () => {
      const start = forwards.length;
      for (const [mode, channel] of [['subscribe', a], ['unsubscribe', b]]) {
        const response = await hit(`${mode} challenge`, verificationRequest(channel.id, mode), 200, 'demo-challenge');
        assert.equal(response.headers['content-type'], 'text/plain; charset=utf-8');
        assert.equal(response.headers['x-content-type-options'], 'nosniff');
      }
      await hit('plain GET', new Request(relayUrl), 404);
      await hit('unexpected verification mode', verificationRequest(a.id, 'other'), 404);
      await hit('empty verification challenge', verificationRequest(a.id, 'subscribe', ''), 404);
      const duplicate = new URL(verificationRequest(a.id).url);
      duplicate.searchParams.append('hub.topic', topic(a.id));
      await hit('duplicate topic', new Request(duplicate), 404);
      expectForwards(start, []);
      return 'subscribe and unsubscribe challenges echoed with 200. Plain and malformed requests returned 404.';
    }],
    ['signed-notification', async () => {
      const start = forwards.length;
      const payload = feed(
        entry(a.id, videoA),
        '<at:deleted-entry ref="demo-tombstone"/>',
        `<!-- ${entry(a.id, videoB)} -->`,
        entry(a.id, 'bad-id'),
        entry(b.id, videoB),
      );
      await hit('signed Atom feed', notification(payload), 204);
      expectForwards(start, [[a, videoA], [b, videoB]]);
      const next = forwards.length;
      setDownstreamStatus(503);
      try {
        await hit('signed Atom feed with downstream error', notification(validFeed), 204);
        expectForwards(next, [[a, videoA, 503]]);
      } finally {
        setDownstreamStatus(204);
      }
      return 'valid Atom entries reached their own targets with verified signatures. The hub received 204 even on downstream 503.';
    }],
    ['signature-rejection', async () => {
      const start = forwards.length;
      await hit('missing hub signature', notification(validFeed, null), 202);
      await hit('bare hub signature', notification(validFeed, sign(validFeed)), 202);
      await hit('invalid hub signature', notification(validFeed, 'sha1=not-hex'), 202);
      await hit('body changed after signing', notification(`${validFeed} `, `sha1=${sign(validFeed)}`), 202);
      await hit('oversized hub body', notification(bodyOverLimit), 202);
      expectForwards(start, []);
      return 'missing, bare, malformed, and mismatched signatures and an oversized body returned 202 with zero forwards.';
    }],
    ['cron-renewal', async () => {
      const start = renewals.length;
      await schedule('daily renewal');
      expectRenewals(start, [...channels.values()]);
      const afterConfigured = renewals.length;
      await schedule('renewal without callback', { ...env, CALLBACK_URL: undefined });
      await schedule('renewal without secret', { ...env, HUB_SECRET: undefined });
      expectRenewals(afterConfigured, []);
      return `trigger ${cron} issued ${channels.size} form-encoded subscriptions. Missing callback or secret triggered zero calls.`;
    }],
    ['test-endpoint', async () => {
      const start = forwards.length;
      await hit('manual bare signature', manual(validJson), 204);
      const secondJson = testBody(b.id, videoB);
      await hit('manual prefixed signature', manual(secondJson, `sha1=${sign(secondJson)}`), 204);
      expectForwards(start, [[a, videoA], [b, videoB]]);
      const afterSuccess = forwards.length;
      await hit('manual missing signature', manual(validJson, null), 401, 'unauthorized\n');
      await hit('manual invalid signature', manual(validJson, 'not-hex'), 401, 'unauthorized\n');
      await hit('manual malformed JSON', manual('{'), 400, 'invalid JSON\n');
      await hit('manual bad video ID', manual(testBody(a.id, 'bad-id')), 400, 'invalid video_id or channel_id\n');
      await hit('manual oversized body', manual(bodyOverLimit), 413, 'payload too large\n');
      await hit('manual missing channel token', manual(validJson), 500, 'channel not configured\n', { ...env, [a.tokenVar]: undefined });
      expectForwards(afterSuccess, []);
      setDownstreamStatus(503);
      try {
        await hit('manual downstream error', manual(validJson), 502, 'downstream failed: 503\n');
        expectForwards(afterSuccess, [[a, videoA, 503]]);
      } finally {
        setDownstreamStatus(204);
      }
      return 'bare and prefixed signatures returned 204 with valid forwards. Failure cases returned 400, 401, 413, 500, and 502.';
    }],
    ['config-channels', async () => {
      const start = forwards.length;
      await hit('unknown topic', verificationRequest(unknownChannelId), 404);
      await hit('unknown notification channel', notification(feed(entry(unknownChannelId, videoA))), 204);
      await hit('unknown manual channel', manual(testBody(unknownChannelId, videoA)), 400, 'invalid video_id or channel_id\n');
      expectForwards(start, []);
      await hit('config-only topic', verificationRequest(extra.id), 200, 'demo-challenge', extendedEnv);
      await hit('config-only notification channel', notification(feed(entry(extra.id, videoA))), 204, '', extendedEnv);
      await hit('config-only manual channel', manual(testBody(extra.id, videoB)), 204, '', extendedEnv);
      expectForwards(start, [[extra, videoA], [extra, videoB]]);
      await hit('extra topic remains absent from original config', verificationRequest(extra.id), 404);
      const renewStart = renewals.length;
      await schedule('config-only renewal expansion', extendedEnv);
      expectRenewals(renewStart, [...channels.values(), extra]);

      const afterExtra = forwards.length;
      const afterExtraRenewals = renewals.length;
      for (const [label, raw] of [['missing', undefined], ['malformed', '{'], ['empty', '{}']]) {
        const broken = { ...env, CHANNELS: raw };
        await hit(`${label} config GET`, verificationRequest(a.id), 404, '', broken);
        await hit(`${label} config notification`, notification(validFeed), 202, '', broken);
        await hit(`${label} config manual request`, manual(validJson), 500, 'channel configuration unavailable\n', broken);
        await schedule(`${label} config renewal`, broken);
      }
      expectForwards(afterExtra, []);
      expectRenewals(afterExtraRenewals, []);
      return 'unknown channels stayed inactive. A config-only addition supported GET, POST, /test, and cron. Unusable config made zero external calls.';
    }],
  ]);
}

function evidenceFiles(driver, summary) {
  return new Map([
    ['requests-and-responses.json', JSON.stringify(driver.requests, null, 2) + '\n'],
    ['forwarded-calls.json', JSON.stringify(driver.forwards, null, 2) + '\n'],
    ['cron-renewals.json', JSON.stringify(driver.renewals, null, 2) + '\n'],
    ['run.txt', summary.join('\n') + '\n'],
  ]);
}

async function main() {
  const [selection = 'all', ...args] = process.argv.slice(2);
  const context = await doctor();
  if (selection === 'doctor' && args.length === 0) return;

  const extended = withExtraChannel(context);
  const driver = harness(context, extended.extra);
  const features = scenarios(context, extended, driver);
  assert(args.length === 0 && (selection === 'all' || features.has(selection)),
    `Expected one of: doctor, all, ${[...features.keys()].join(', ')}`);

  const chosen = selection === 'all' ? features : [[selection, features.get(selection)]];
  const summary = [context.message];
  const originalFetch = globalThis.fetch;
  let files;
  globalThis.fetch = driver.externalFetch;
  try {
    for (const [name, drive] of chosen) {
      const line = `PASS ${name}: ${await drive()}`;
      summary.push(line);
      console.log(line);
    }
    driver.checkExternalCalls();
    if (selection === 'all') {
      files = evidenceFiles(driver, summary);
      await mkdir(evidenceDir, { recursive: true });
      for (const [name, content] of files) await writeFile(new URL(name, evidenceDir), content);
      console.log(`Evidence: wrote ${files.size} files to verification/evidence/latest/.`);
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.log('Cleanup: restored fetch. No listener or scratch files created.');
  }
  if (files) {
    for (const name of files.keys()) await access(new URL(name, evidenceDir));
    console.log('Evidence: confirmed all files remain after cleanup.');
  }
}

await main();
