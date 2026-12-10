// YouTube WebSub (PubSubHubbub) to Grok Bot routine webhook relay.
// See README.md for behavior choices and status codes.

export const HUB_SUBSCRIBE_URL = 'https://pubsubhubbub.appspot.com/subscribe';
export const LEASE_SECONDS = '864000';

const MAX_BODY_BYTES = 65536;
const FORWARD_TIMEOUT_MS = 10000;
const SHA1_BYTES = 20;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const BINDING_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_BINDINGS = new Set(['CHANNELS', 'CALLBACK_URL', 'HUB_SECRET']);

function isChannelBinding(name) {
  return typeof name === 'string' && BINDING_NAME_RE.test(name) && !RESERVED_BINDINGS.has(name);
}

// Index the configured routes by YouTube channel ID. Reject the entire value on errors.
export function parseChannels(raw) {
  if (typeof raw !== 'string') return null;

  let config;
  try {
    config = JSON.parse(raw);
  } catch {
    return null;
  }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) return null;

  const channels = new Map();
  for (const channel of Object.values(config)) {
    const { channelId, urlVar, tokenVar } = channel ?? {};
    if (typeof channelId !== 'string' || !CHANNEL_ID_RE.test(channelId) || channels.has(channelId)
        || !isChannelBinding(urlVar) || !isChannelBinding(tokenVar) || urlVar === tokenVar) {
      return null;
    }
    channels.set(channelId, { urlVar, tokenVar });
  }
  return channels.size > 0 ? channels : null;
}

export function topicUrl(channelId) {
  return `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${channelId}`;
}

function isValidVideoId(videoId) {
  return typeof videoId === 'string' && VIDEO_ID_RE.test(videoId);
}

// ---------- crypto helpers ----------

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmac(hash, secret, bytes) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes));
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Verifies a hex HMAC-SHA1 of `body`. `requirePrefix`: the hex must be preceded by "sha1="
// (hub); otherwise the prefix is optional (/test).
async function verifySignature(secret, body, header, { requirePrefix }) {
  if (!secret || typeof header !== 'string') return false;
  let hex = header;
  if (hex.startsWith('sha1=')) hex = hex.slice(5);
  else if (requirePrefix) return false;
  const given = hexToBytes(hex);
  if (!given || given.length !== SHA1_BYTES) return false;
  const expected = await hmac('SHA-1', secret, body);
  return timingSafeEqual(given, expected);
}

// ---------- body reading with a hard cap ----------

// Returns the raw body as a Uint8Array, or null if it exceeds `limit` bytes.
async function readBodyCapped(request, limit = MAX_BODY_BYTES) {
  const declared = request.headers.get('content-length');
  if (declared !== null && /^\d+$/.test(declared.trim()) && Number(declared.trim()) > limit) {
    return null;
  }
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

// ---------- Atom parsing ----------

const COMMENT_RE = /<!--[\s\S]*?-->/g;
// Tombstones: <at:deleted-entry .../> or <at:deleted-entry ...>...</at:deleted-entry>, any prefix.
const DELETED_ENTRY_RE = /<(?:[\w.-]+:)?deleted-entry\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:[\w.-]+:)?deleted-entry\s*>)/g;
// Only the unprefixed Atom <entry> element (never matches deleted-entry or self-closing <entry/>).
const ENTRY_RE = /<entry(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/entry\s*>/g;

function singleTagText(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}\\s*>`, 'g');
  const matches = [...xml.matchAll(re)];
  return matches.length === 1 ? matches[0][1].trim() : null;
}

// Returns [{ videoId, channelId }] for every entry with a valid video id and a known channel id.
// No entity decoding: valid ids never contain '&', so encoded values simply fail validation.
function parseEntries(xml, channels) {
  const cleaned = xml.replace(COMMENT_RE, '').replace(DELETED_ENTRY_RE, '');
  const result = [];
  for (const [, inner] of cleaned.matchAll(ENTRY_RE)) {
    const videoId = singleTagText(inner, 'yt:videoId');
    const channelId = singleTagText(inner, 'yt:channelId');
    if (isValidVideoId(videoId) && channels.has(channelId)) {
      result.push({ videoId, channelId });
    }
  }
  return result;
}

// ---------- forwarding ----------

// Stripe-style signature: `t=<unix seconds>,v1=<lowercase hex HMAC-SHA256(token, "<t>.<body>")>`.
// The receiver is responsible for checking that `t` is recent.
async function relaySignature(token, t, body) {
  const mac = await hmac('SHA-256', token, new TextEncoder().encode(`${t}.${body}`));
  return `t=${t},v1=${bytesToHex(mac)}`;
}

// Returns { ok, status } where status is the downstream HTTP status, 'unconfigured', or 'error'.
async function forward(env, { urlVar, tokenVar }, channelId, videoId) {
  const url = env[urlVar];
  const token = env[tokenVar];
  if (typeof url !== 'string' || !url || typeof token !== 'string' || !token) {
    console.error(`forward skipped: ${urlVar} or ${tokenVar} not configured`);
    return { ok: false, status: 'unconfigured' };
  }
  // Stringify once: this exact string is both signed and sent.
  const body = JSON.stringify({ video_id: videoId, channel_id: channelId, source: 'websub' });
  const t = Math.floor(Date.now() / 1000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Relay-Signature': await relaySignature(token, t, body) },
      body,
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    console.log(`forward channel=${channelId} video=${videoId} t=${t} status=${res.status}`);
    return { ok: res.ok, status: res.status };
  } catch (err) {
    console.error(`forward channel=${channelId} video=${videoId} failed: ${err?.name ?? 'Error'}`);
    return { ok: false, status: 'error' };
  }
}

// ---------- route handlers ----------

function single(params, name) {
  const values = params.getAll(name);
  return values.length === 1 ? values[0] : null;
}

function handleVerification(url, channels) {
  const mode = single(url.searchParams, 'hub.mode');
  const topic = single(url.searchParams, 'hub.topic');
  const challenge = single(url.searchParams, 'hub.challenge');
  if ((mode !== 'subscribe' && mode !== 'unsubscribe') || !challenge || !channels
      || !Array.from(channels.keys()).some((channelId) => topicUrl(channelId) === topic)) {
    return new Response(null, { status: 404 });
  }
  console.log(`verify mode=${mode} ok`);
  return new Response(challenge, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function handleNotification(request, env, channels) {
  if (!channels) {
    console.error('notification dropped: CHANNELS missing or invalid');
    return new Response(null, { status: 202 });
  }
  const body = await readBodyCapped(request);
  if (!body) {
    console.warn('notification dropped: body over 64 KiB');
    return new Response(null, { status: 202 });
  }
  const signature = request.headers.get('x-hub-signature');
  if (!(await verifySignature(env.HUB_SECRET, body, signature, { requirePrefix: true }))) {
    console.warn(`notification dropped: ${signature ? 'bad' : 'missing'} signature`);
    return new Response(null, { status: 202 });
  }
  let xml;
  try {
    xml = new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    console.warn('notification dropped: body is not UTF-8');
    return new Response(null, { status: 204 });
  }
  const entries = parseEntries(xml, channels);
  if (entries.length === 0) console.log('notification: no forwardable entries');
  await Promise.all(entries.map(({ channelId, videoId }) => forward(env, channels.get(channelId), channelId, videoId)));
  return new Response(null, { status: 204 });
}

async function handleTest(request, env, channels) {
  const body = await readBodyCapped(request);
  if (!body) return new Response('payload too large\n', { status: 413 });

  const signature = request.headers.get('x-test-signature');
  if (!(await verifySignature(env.HUB_SECRET, body, signature, { requirePrefix: false }))) {
    return new Response('unauthorized\n', { status: 401 });
  }
  if (!channels) return new Response('channel configuration unavailable\n', { status: 500 });
  let payload;
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return new Response('invalid JSON\n', { status: 400 });
  }
  const videoId = payload?.video_id;
  const channelId = payload?.channel_id;
  const channel = channels.get(channelId);
  if (!isValidVideoId(videoId) || !channel) {
    return new Response('invalid video_id or channel_id\n', { status: 400 });
  }
  const { ok, status } = await forward(env, channel, channelId, videoId);
  if (status === 'unconfigured') return new Response('channel not configured\n', { status: 500 });
  if (!ok) return new Response(`downstream failed: ${status}\n`, { status: 502 });
  return new Response(null, { status: 204 });
}

// ---------- scheduled renewal ----------

async function renewSubscriptions(env, channels) {
  if (!channels) {
    console.error('renew skipped: CHANNELS missing or invalid');
    return;
  }
  if (!env.CALLBACK_URL || !env.HUB_SECRET) {
    console.error('renew skipped: CALLBACK_URL or HUB_SECRET not configured');
    return;
  }
  for (const channelId of channels.keys()) {
    const form = new URLSearchParams({
      'hub.mode': 'subscribe',
      'hub.topic': topicUrl(channelId),
      'hub.callback': env.CALLBACK_URL,
      'hub.secret': env.HUB_SECRET,
      'hub.lease_seconds': LEASE_SECONDS,
      'hub.verify': 'async',
    });
    try {
      const res = await fetch(HUB_SUBSCRIBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
      });
      console.log(`renew channel=${channelId} status=${res.status}`);
    } catch (err) {
      console.error(`renew channel=${channelId} failed: ${err?.name ?? 'Error'}`);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const channels = parseChannels(env.CHANNELS);
    if (url.pathname === '/' && request.method === 'GET') return handleVerification(url, channels);
    if (url.pathname === '/' && request.method === 'POST') return handleNotification(request, env, channels);
    if (url.pathname === '/test' && request.method === 'POST') return handleTest(request, env, channels);
    return new Response(null, { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(renewSubscriptions(env, parseChannels(env.CHANNELS)));
  },
};
