import { getSession, getStoredAuth, hasEnvCreds, hasKv, json } from '../../_shared/admin.js';

export async function onRequestGet({ request, env }) {
  const kvBound = hasKv(env);
  const envManaged = hasEnvCreds(env);
  const stored = envManaged || !kvBound ? null : await getStoredAuth(env);
  const session = kvBound ? await getSession(request, env) : null;

  return json({
    configured: envManaged || Boolean(stored),
    envManaged,
    kvBound,
    authenticated: Boolean(session),
    username: session ? session.username : null,
  });
}
