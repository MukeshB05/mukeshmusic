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

function normalizePath(rawPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  const collapsed = decoded.replace(/\/{2,}/g, '/').toLowerCase();
  return collapsed.length > 1 && collapsed.endsWith('/') ? collapsed.slice(0, -1) : collapsed;
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const normalized = normalizePath(url.pathname);
  if (normalized === null) {
    return new Response(null, { status: 400 });
  }

  const hasDotSegment = normalized.split('/').some((seg) => seg.startsWith('.') && seg !== '');
  if (
    BLOCKED_FILES.has(normalized) ||
    normalized === '/data' ||
    normalized.startsWith('/data/') ||
    normalized === '/node_modules' ||
    normalized.startsWith('/node_modules/') ||
    normalized === '/functions' ||
    normalized.startsWith('/functions/') ||
    hasDotSegment
  ) {
    return new Response('Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  return context.next();
}
