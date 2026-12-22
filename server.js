import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.resolve(path.dirname(__filename));
const INDEX_FILE = path.join(__dirname, 'index.html');
const DATA_DIR = path.join(__dirname, 'data');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const FEST_FILE = path.join(DATA_DIR, 'festivals.json');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/bun.lockb',
  '/yarn.lock',
  '/pnpm-lock.yaml',
  '/metadata.json',
  '/_headers',
  '/_redirects',
  '/_routes.json',
  '/.env',
  '/.env.example',
]);

const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_SESSIONS = 50;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_FAILS = 8;
const USERNAME_RE = /^[A-Za-z0-9._@-]{3,40}$/;
const FEST_THEMES = new Set(['royal', 'gold', 'crimson', 'emerald', 'saffron', 'rose']);
const FEST_DATE_RE = /^(\d{2}-\d{2}|\d{4}-\d{2}-\d{2})$/;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

const sessions = new Map();
const failBuckets = new Map();

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function safeEqualText(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function scryptAsync(password, saltHex) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString('hex'));
    });
  });
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
}

async function atomicWriteJson(targetPath, payload) {
  await ensureDataDir();
  const tmpPath = `${targetPath}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmpPath, targetPath);
}

async function readJsonSafe(targetPath) {
  try {
    const text = await fs.readFile(targetPath, 'utf8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function hasEnvCreds() {
  return typeof process.env.ADMIN_PASSWORD === 'string' && process.env.ADMIN_PASSWORD.length > 0;
}

function envUsername() {
  const raw = typeof process.env.ADMIN_USERNAME === 'string' ? process.env.ADMIN_USERNAME.trim() : '';
  return raw || 'admin';
}

async function getStoredAuth() {
  const data = await readJsonSafe(AUTH_FILE);
  if (!data || typeof data !== 'object') return null;
  if (typeof data.username !== 'string' || typeof data.salt !== 'string' || typeof data.hash !== 'string') {
    return null;
  }
  return data;
}

async function verifyPasswordHash(password, stored) {
  const derivedHex = await scryptAsync(password, stored.salt);
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(stored.hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function pruneSessions() {
  const now = Date.now();
  for (const [token, info] of sessions.entries()) {
    if (!info || info.expiresAt <= now) sessions.delete(token);
  }
}

function createSession(username) {
  pruneSessions();
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(token, { username, expiresAt });
  return { token, username, expiresIn: Math.floor(SESSION_TTL_MS / 1000) };
}

function getBearerToken(req) {
  const auth = req.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return '';
  const token = auth.slice(7).trim();
  return token.length >= 20 && token.length <= 128 ? token : '';
}

function getSession(req) {
  const token = getBearerToken(req);
  if (!token) return null;
  pruneSessions();
  const info = sessions.get(token);
  if (!info) return null;
  return { token, ...info };
}

function requireAdmin(req, res, next) {
  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Admin sign-in required.' });
  }
  req.adminSession = session;
  return next();
}

function clientIpKey(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 80);
}

function checkRateLimit(req) {
  const key = clientIpKey(req);
  const now = Date.now();
  const bucket = failBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) return { blocked: false, retryAfter: 0 };
  if (bucket.count >= RATE_MAX_FAILS) {
    return { blocked: true, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { blocked: false, retryAfter: 0 };
}

function recordFailure(req) {
  const key = clientIpKey(req);
  const now = Date.now();
  const bucket = failBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (failBuckets.size > 500) {
      for (const [k, v] of failBuckets.entries()) {
        if (v.resetAt <= now) failBuckets.delete(k);
      }
    }
    failBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
}

function clearFailures(req) {
  failBuckets.delete(clientIpKey(req));
}

function sanitizeFestCfg(raw) {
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

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).end();
  }

  const normalized = path.posix.normalize(decodedPath).toLowerCase();
  if (
    BLOCKED_FILES.has(normalized) ||
    normalized === '/node_modules' ||
    normalized.startsWith('/node_modules/') ||
    normalized === '/data' ||
    normalized.startsWith('/data/') ||
    normalized === '/functions' ||
    normalized.startsWith('/functions/') ||
    normalized.split('/').some((seg) => seg.startsWith('.') && seg !== '')
  ) {
    return res.status(404).end();
  }

  if (normalized.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }

  return next();
});

app.use('/api', express.json({ limit: '64kb' }));

app.get('/api/admin/status', async (req, res) => {
  const envManaged = hasEnvCreds();
  const stored = envManaged ? null : await getStoredAuth();
  const session = getSession(req);
  return res.json({
    configured: envManaged || Boolean(stored),
    envManaged,
    kvBound: true,
    authenticated: Boolean(session),
    username: session ? session.username : null,
  });
});

let setupInFlight = false;
app.post('/api/admin/setup', async (req, res) => {
  const limit = checkRateLimit(req);
  if (limit.blocked) {
    return res.status(429).json({ error: `Too many attempts. Try again in ${limit.retryAfter}s.` });
  }
  if (setupInFlight) {
    return res.status(409).json({ error: 'Setup already in progress.' });
  }
  setupInFlight = true;
  try {
    if (hasEnvCreds() || (await getStoredAuth())) {
      return res.status(403).json({ error: 'Admin account is already configured.' });
    }
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({ error: 'Username must be 3–40 characters (letters, numbers, . _ @ -).' });
    }
    if (password.length < 8 || password.length > 256) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await scryptAsync(password, salt);
    await atomicWriteJson(AUTH_FILE, {
      username,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });
    clearFailures(req);
    const session = createSession(username);
    return res.status(201).json(session);
  } catch {
    return res.status(500).json({ error: 'Could not save creator credentials.' });
  } finally {
    setupInFlight = false;
  }
});

app.post('/api/admin/login', async (req, res) => {
  const limit = checkRateLimit(req);
  if (limit.blocked) {
    return res.status(429).json({ error: `Too many failed attempts. Try again in ${limit.retryAfter}s.` });
  }
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password || username.length > 64 || password.length > 256) {
    recordFailure(req);
    return res.status(400).json({ error: 'Enter both username and password.' });
  }

  try {
    if (hasEnvCreds()) {
      const userOk = safeEqualText(username, envUsername());
      const passOk = safeEqualText(password, process.env.ADMIN_PASSWORD);
      if (!userOk || !passOk) {
        recordFailure(req);
        return res.status(401).json({ error: 'Invalid username or password.' });
      }
      clearFailures(req);
      return res.json(createSession(envUsername()));
    }

    const stored = await getStoredAuth();
    if (!stored) {
      return res.status(409).json({ error: 'Admin account not set up yet.' });
    }
    const userOk = safeEqualText(username, stored.username);
    const passOk = await verifyPasswordHash(password, stored);
    if (!userOk || !passOk) {
      recordFailure(req);
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    clearFailures(req);
    return res.json(createSession(stored.username));
  } catch {
    return res.status(500).json({ error: 'Sign-in check failed. Please try again.' });
  }
});

app.post('/api/admin/logout', (req, res) => {
  const token = getBearerToken(req);
  if (token) sessions.delete(token);
  return res.json({ ok: true });
});

app.post('/api/admin/change-password', requireAdmin, async (req, res) => {
  if (hasEnvCreds()) {
    return res.status(403).json({ error: 'Password is managed by server environment settings.' });
  }
  const limit = checkRateLimit(req);
  if (limit.blocked) {
    return res.status(429).json({ error: `Too many attempts. Try again in ${limit.retryAfter}s.` });
  }
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!currentPassword || currentPassword.length > 256) {
    return res.status(400).json({ error: 'Enter your current password.' });
  }
  if (newPassword.length < 8 || newPassword.length > 256) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  try {
    const stored = await getStoredAuth();
    if (!stored) {
      return res.status(409).json({ error: 'Admin account not found.' });
    }
    const ok = await verifyPasswordHash(currentPassword, stored);
    if (!ok) {
      recordFailure(req);
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await scryptAsync(newPassword, salt);
    await atomicWriteJson(AUTH_FILE, {
      username: stored.username,
      salt,
      hash,
      createdAt: stored.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    sessions.clear();
    clearFailures(req);
    return res.json(createSession(stored.username));
  } catch {
    return res.status(500).json({ error: 'Could not update password.' });
  }
});

app.get('/api/festivals', async (_req, res) => {
  const saved = await readJsonSafe(FEST_FILE);
  const cfg = sanitizeFestCfg(saved);
  return res.json({ config: cfg });
});

app.put('/api/festivals', requireAdmin, async (req, res) => {
  const cfg = sanitizeFestCfg(req.body);
  if (!cfg) {
    return res.status(400).json({ error: 'Invalid festival configuration.' });
  }
  try {
    await atomicWriteJson(FEST_FILE, cfg);
    return res.json({ ok: true, config: cfg });
  } catch {
    return res.status(500).json({ error: 'Could not save festival settings.' });
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

const DIST_DIR = path.join(__dirname, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');

async function startServer() {
  const { existsSync } = await import('node:fs');
  if (existsSync(DIST_INDEX) && process.env.VITE_DEV !== '1') {
    app.use(express.static(DIST_DIR, { index: 'index.html', dotfiles: 'ignore' }));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !path.extname(req.path)) {
        return res.sendFile(DIST_INDEX);
      }
      return next();
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
