import {
  AUTH_KEY,
  PBKDF2_ITERATIONS,
  checkRateLimit,
  clearFailures,
  createSession,
  getSession,
  getStoredAuth,
  hasEnvCreds,
  hasKv,
  hashPassword,
  json,
  missingKvResponse,
  randomHex,
  readJsonBody,
  recordFailure,
  revokeSession,
  verifyPasswordHash,
} from '../../_shared/admin.js';

export async function onRequestPost({ request, env }) {
  if (!hasKv(env)) return missingKvResponse();

  const session = await getSession(request, env);
  if (!session) return json({ error: 'Admin sign-in required.' }, 401);

  if (hasEnvCreds(env)) {
    return json({ error: 'Password is managed by Cloudflare Pages environment secrets.' }, 403);
  }

  const limit = await checkRateLimit(request, env);
  if (limit.blocked) {
    return json({ error: `Too many attempts. Try again in ${limit.retryAfter}s.` }, 429);
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status);

  const currentPassword = typeof parsed.data.currentPassword === 'string' ? parsed.data.currentPassword : '';
  const newPassword = typeof parsed.data.newPassword === 'string' ? parsed.data.newPassword : '';
  if (!currentPassword || currentPassword.length > 256) {
    return json({ error: 'Enter your current password.' }, 400);
  }
  if (newPassword.length < 8 || newPassword.length > 256) {
    return json({ error: 'New password must be at least 8 characters.' }, 400);
  }

  try {
    const stored = await getStoredAuth(env);
    if (!stored) return json({ error: 'Admin account not found.' }, 409);

    const ok = await verifyPasswordHash(currentPassword, stored);
    if (!ok) {
      await recordFailure(request, env);
      return json({ error: 'Current password is incorrect.' }, 401);
    }

    const salt = randomHex(16);
    const hash = await hashPassword(newPassword, salt, PBKDF2_ITERATIONS);
    await env.ADMIN_KV.put(
      AUTH_KEY,
      JSON.stringify({
        username: stored.username,
        salt,
        hash,
        iterations: PBKDF2_ITERATIONS,
        createdAt: stored.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    );
    await revokeSession(request, env);
    await clearFailures(request, env);
    return json(await createSession(env, stored.username));
  } catch {
    return json({ error: 'Could not update password.' }, 500);
  }
}
