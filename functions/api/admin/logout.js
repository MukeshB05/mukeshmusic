import { json, revokeSession } from '../../_shared/admin.js';

export async function onRequestPost({ request, env }) {
  await revokeSession(request, env);
  return json({ ok: true });
}
