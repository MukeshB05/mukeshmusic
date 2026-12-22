import {
  checkRateLimit,
  clearFailures,
  createSession,
  envUsername,
  getStoredAuth,
  hasEnvCreds,
  hasKv,
  json,
  missingKvResponse,
  readJsonBody,
  recordFailure,
  safeEqualText,
  verifyPasswordHash,
} from '../../_shared/admin.js';

export async function onRequestPost({ request, env }) {
  if (!hasKv(env)) return missingKvResponse();

  const limit = await checkRateLimit(request, env);
  if (limit.blocked) {
    return json({ error: `Too many failed attempts. Try again in ${limit.retryAfter}s.` }, 429);
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status);

  const username = typeof parsed.data.username === 'string' ? parsed.data.username.trim() : '';
  const password = typeof parsed.data.password === 'string' ? parsed.data.password : '';
  if (!username || !password || username.length > 64 || password.length > 256) {
    await recordFailure(request, env);
    return json({ error: 'Enter both username and password.' }, 400);
  }

  try {
    if (hasEnvCreds(env)) {
      const targetUser = envUsername(env);
      const [userOk, passOk] = await Promise.all([
        safeEqualText(username, targetUser),
        safeEqualText(password, env.ADMIN_PASSWORD),
      ]);
      if (!userOk || !passOk) {
        await recordFailure(request, env);
        return json({ error: 'Invalid username or password.' }, 401);
      }
      await clearFailures(request, env);
      return json(await createSession(env, targetUser));
    }

    const stored = await getStoredAuth(env);
    if (!stored) {
      return json({ error: 'Admin account not set up yet.' }, 409);
    }

    const [userOk, passOk] = await Promise.all([
      safeEqualText(username, stored.username),
      verifyPasswordHash(password, stored),
    ]);
    if (!userOk || !passOk) {
      await recordFailure(request, env);
      return json({ error: 'Invalid username or password.' }, 401);
    }

    await clearFailures(request, env);
    return json(await createSession(env, stored.username));
  } catch {
    return json({ error: 'Sign-in check failed. Please try again.' }, 500);
  }
}
