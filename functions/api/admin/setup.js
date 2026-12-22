import {
  AUTH_KEY,
  PBKDF2_ITERATIONS,
  USERNAME_RE,
  checkRateLimit,
  clearFailures,
  createSession,
  getStoredAuth,
  hasEnvCreds,
  hasKv,
  hashPassword,
  json,
  missingKvResponse,
  randomHex,
  readJsonBody,
} from '../../_shared/admin.js';

export async function onRequestPost({ request, env }) {
  if (!hasKv(env)) return missingKvResponse();

  const limit = await checkRateLimit(request, env);
  if (limit.blocked) {
    return json({ error: `Too many attempts. Try again in ${limit.retryAfter}s.` }, 429);
  }

  if (hasEnvCreds(env) || (await getStoredAuth(env))) {
    return json({ error: 'Admin account is already configured.' }, 403);
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status);

  const username = typeof parsed.data.username === 'string' ? parsed.data.username.trim() : '';
  const password = typeof parsed.data.password === 'string' ? parsed.data.password : '';
  if (!USERNAME_RE.test(username)) {
    return json({ error: 'Username must be 3–40 characters (letters, numbers, . _ @ -).' }, 400);
  }
  if (password.length < 8 || password.length > 256) {
    return json({ error: 'Password must be at least 8 characters.' }, 400);
  }

  try {
    const salt = randomHex(16);
    const hash = await hashPassword(password, salt, PBKDF2_ITERATIONS);
    await env.ADMIN_KV.put(
      AUTH_KEY,
      JSON.stringify({
        username,
        salt,
        hash,
        iterations: PBKDF2_ITERATIONS,
        createdAt: new Date().toISOString(),
      })
    );
    await clearFailures(request, env);
    const session = await createSession(env, username);
    return json(session, 201);
  } catch {
    return json({ error: 'Could not save creator credentials.' }, 500);
  }
}
