const enc = new TextEncoder();

export const SESSION_TTL_SEC = 2 * 60 * 60;
export const RATE_WINDOW_SEC = 15 * 60;
export const RATE_MAX_FAILS = 8;
export const PBKDF2_ITERATIONS = 100000;
export const MAX_BODY_BYTES = 64 * 1024;
export const USERNAME_RE = /^[A-Za-z0-9._@-]{3,40}$/;

const FEST_THEMES = new Set(['royal', 'gold', 'crimson', 'emerald', 'saffron', 'rose']);
const FEST_DATE_RE = /^(\d{2}-\d{2}|\d{4}-\d{2}-\d{2})$/;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export const AUTH_KEY = 'auth:admin';
export const FEST_KEY = 'festivals:config';

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}

export function hasKv(env) {
  return Boolean(
    env &&
      env.ADMIN_KV &&
      typeof env.ADMIN_KV.get === 'function' &&
      typeof env.ADMIN_KV.put === 'function' &&
      typeof env.ADMIN_KV.delete === 'function'
  );
}

export function missingKvResponse() {
  return json(
    {
      error:
        'ADMIN_KV binding is missing. In Cloudflare Pages, bind a KV namespace named ADMIN_KV under Settings → Functions → KV namespace bindings, then redeploy.',
    },
    503
  );
}

export function hasEnvCreds(env) {
  return Boolean(env && typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length > 0);
}

export function envUsername(env) {
  const raw = env && typeof env.ADMIN_USERNAME === 'string' ? env.ADMIN_USERNAME.trim() : '';
  return raw || 'admin';
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomBase64Url(byteLen = 32) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomHex(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Bytes(value) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(String(value)));
  return new Uint8Array(buf);
}

export async function sha256Hex(value) {
  return bytesToHex(await sha256Bytes(value));
}

export function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(a, b);
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function safeEqualText(a, b) {
  const [da, db] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  return timingSafeEqualBytes(da, db);
}

export async function hashPassword(password, saltHex, iterations = PBKDF2_ITERATIONS) {
  const saltBytes = hexToBytes(saltHex);
  if (!saltBytes) throw new Error('Invalid salt');
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    key,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function verifyPasswordHash(password, stored) {
  if (!stored || typeof stored.salt !== 'string' || typeof stored.hash !== 'string') return false;
  const iterations = Number.isInteger(stored.iterations) && stored.iterations >= 10000 && stored.iterations <= PBKDF2_ITERATIONS
    ? stored.iterations
    : PBKDF2_ITERATIONS;
  const derivedHex = await hashPassword(password, stored.salt, iterations);
  const a = hexToBytes(derivedHex);
  const b = hexToBytes(stored.hash);
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqualBytes(a, b);
}

export async function readJsonBody(request) {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return { ok: false, error: 'Expected JSON request body.', status: 400 };
  }
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) {
    return { ok: false, error: 'Request body too large.', status: 413 };
  }
  try {
    const text = await request.text();
    if (enc.encode(text).byteLength > MAX_BODY_BYTES) {
      return { ok: false, error: 'Request body too large.', status: 413 };
    }
    const data = JSON.parse(text || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Invalid JSON object.', status: 400 };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Invalid JSON payload.', status: 400 };
  }
}

export function getBearerToken(request) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return '';
  const token = auth.slice(7).trim();
  return token.length >= 20 && token.length <= 128 ? token : '';
}

export async function getStoredAuth(env) {
  if (!hasKv(env)) return null;
  try {
    const data = await env.ADMIN_KV.get(AUTH_KEY, { type: 'json' });
    if (!data || typeof data !== 'object') return null;
    if (typeof data.username !== 'string' || typeof data.salt !== 'string' || typeof data.hash !== 'string') {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export async function createSession(env, username) {
  const token = randomBase64Url(32);
  const tokenHash = await sha256Hex(token);
  await env.ADMIN_KV.put(
    `sess:${tokenHash}`,
    JSON.stringify({ username, createdAt: Date.now() }),
    { expirationTtl: SESSION_TTL_SEC }
  );
  return { token, username, expiresIn: SESSION_TTL_SEC };
}

export async function getSession(request, env) {
  if (!hasKv(env)) return null;
  const token = getBearerToken(request);
  if (!token) return null;
  try {
    const tokenHash = await sha256Hex(token);
    const info = await env.ADMIN_KV.get(`sess:${tokenHash}`, { type: 'json' });
    if (!info || typeof info.username !== 'string') return null;
    return { tokenHash, username: info.username };
  } catch {
    return null;
  }
}

export async function revokeSession(request, env) {
  if (!hasKv(env)) return;
  const token = getBearerToken(request);
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await env.ADMIN_KV.delete(`sess:${tokenHash}`);
}

async function rateKey(request) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  const ipHash = await sha256Hex(ip.split(',')[0].trim().slice(0, 80));
  return `rl:${ipHash}`;
}

export async function checkRateLimit(request, env) {
  if (!hasKv(env)) return { blocked: false, retryAfter: 0 };
  try {
    const key = await rateKey(request);
    const bucket = await env.ADMIN_KV.get(key, { type: 'json' });
    const now = Date.now();
    if (!bucket || bucket.resetAt <= now) return { blocked: false, retryAfter: 0 };
    if (bucket.count >= RATE_MAX_FAILS) {
      return { blocked: true, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
    }
    return { blocked: false, retryAfter: 0 };
  } catch {
    return { blocked: false, retryAfter: 0 };
  }
}

export async function recordFailure(request, env) {
  if (!hasKv(env)) return;
  try {
    const key = await rateKey(request);
    const now = Date.now();
    const bucket = await env.ADMIN_KV.get(key, { type: 'json' });
    const next = !bucket || bucket.resetAt <= now
      ? { count: 1, resetAt: now + RATE_WINDOW_SEC * 1000 }
      : { count: bucket.count + 1, resetAt: bucket.resetAt };
    const ttl = Math.max(60, Math.ceil((next.resetAt - now) / 1000));
    await env.ADMIN_KV.put(key, JSON.stringify(next), { expirationTtl: ttl });
  } catch {}
}

export async function clearFailures(request, env) {
  if (!hasKv(env)) return;
  try {
    await env.ADMIN_KV.delete(await rateKey(request));
  } catch {}
}

export function sanitizeFestCfg(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const cfg = { enabled: true, splash: true, daily: false, local: true, disabled: {}, custom: [], override: null };
  if (typeof raw.enabled === 'boolean') cfg.enabled = raw.enabled;
  if (typeof raw.splash === 'boolean') cfg.splash = raw.splash;
  if (typeof raw.daily === 'boolean') cfg.daily = raw.daily;
  if (typeof raw.local === 'boolean') cfg.local = raw.local;
  if (raw.disabled && typeof raw.disabled === 'object' && !Array.isArray(raw.disabled)) {
    for (const k of Object.keys(raw.disabled).slice(0, 100)) {
      if (raw.disabled[k]) cfg.disabled[String(k).slice(0, 40)] = true;
    }
  }
  if (Array.isArray(raw.custom)) {
    cfg.custom = raw.custom
      .slice(0, 100)
      .filter((x) => x && typeof x === 'object' && x.id && x.name && FEST_DATE_RE.test(String(x.date || '')))
      .map((x) => ({
        id: String(x.id).slice(0, 40),
        name: String(x.name).trim().slice(0, 60),
        date: String(x.date),
        msg: String(x.msg || 'Warm wishes from MukeshMusic4U').trim().slice(0, 160),
        theme: FEST_THEMES.has(x.theme) ? x.theme : 'gold',
        enabled: x.enabled !== false,
      }))
      .filter((x) => x.name.length > 0);
  }
  if (raw.override && typeof raw.override === 'object' && !Array.isArray(raw.override) && raw.override.title) {
    const title = String(raw.override.title).trim().slice(0, 80);
    if (title) {
      cfg.override = {
        title,
        msg: String(raw.override.msg || '').trim().slice(0, 160),
        theme: FEST_THEMES.has(raw.override.theme) ? raw.override.theme : 'royal',
        until: YMD_RE.test(String(raw.override.until || '')) ? String(raw.override.until) : '',
      };
    }
  }
  return cfg;
}
