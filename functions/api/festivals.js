import {
  FEST_KEY,
  getSession,
  hasKv,
  json,
  missingKvResponse,
  readJsonBody,
  sanitizeFestCfg,
} from '../_shared/admin.js';

export async function onRequestGet({ env }) {
  if (!hasKv(env)) return json({ config: null });
  try {
    const saved = await env.ADMIN_KV.get(FEST_KEY, { type: 'json' });
    return json({ config: sanitizeFestCfg(saved) });
  } catch {
    return json({ config: null });
  }
}

export async function onRequestPut({ request, env }) {
  if (!hasKv(env)) return missingKvResponse();

  const session = await getSession(request, env);
  if (!session) return json({ error: 'Admin sign-in required.' }, 401);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status);

  const cfg = sanitizeFestCfg(parsed.data);
  if (!cfg) return json({ error: 'Invalid festival configuration.' }, 400);

  try {
    await env.ADMIN_KV.put(FEST_KEY, JSON.stringify(cfg));
    return json({ ok: true, config: cfg });
  } catch {
    return json({ error: 'Could not save festival settings.' }, 500);
  }
}
