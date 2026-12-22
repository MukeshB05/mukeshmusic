const CACHE_NAME = 'mm4u-shell-v16';
const APP_SHELL = [
  '/',
  '/manifest.json',
  '/favicon.ico',
  '/image/icon-180.png',
  '/image/icon-192.png',
  '/image/icon-512.png',
  '/image/icon-512-maskable.png',
  '/image/MukeshMusic4USplash.gif',
  '/image/MukeshMusic4ULogoReveal.gif',
  '/image/dreamly5tv.png',
  '/image/MukeshB.png',
  'https://cdnjs.cloudflare.com/ajax/libs/tailwindcss/2.2.19/tailwind.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js'
];
const CDN_ORIGIN = 'https://cdnjs.cloudflare.com';

// Strip Cloudflare Pages 308 redirect flag so Safari/iOS accept cached navigate responses
async function cleanResponse(res) {
  if (!res || !res.redirected) return res;
  const body = await res.clone().blob();
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers
  });
}

function isValidShellAsset(pathname, res) {
  if (!res || !res.ok) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (pathname.startsWith('/image/') && ct.includes('text/html')) return false;
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL.map(async (url) => {
          try {
            const isExternal = url.startsWith('http');
            const req = isExternal ? new Request(url, { mode: 'cors' }) : url;
            const res = await fetch(req, isExternal ? undefined : { cache: 'no-cache' });
            const pathname = isExternal ? '' : url;
            if (!isExternal && !isValidShellAsset(pathname, res)) return;
            if (!res || !res.ok) return;
            const toCache = isExternal ? res : await cleanResponse(res);
            await cache.put(url, toCache);
          } catch {}
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never intercept service worker update checks, API calls, or live connectivity pings
  if (url.origin === self.location.origin) {
    if (url.pathname === '/sw.js') return;
    if (url.pathname.startsWith('/api/')) return;
    if (url.pathname === '/manifest.json' && url.search) return;
  }

  // Immutable versioned CDN assets (Tailwind, Font Awesome CSS/fonts, lamejs): cache-first for full offline UI fidelity
  if (url.origin === CDN_ORIGIN) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached);
      })
    );
    return;
  }

  // Only handle same-origin app shell beyond the CDN allowlist
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(async (res) => {
          const clean = await cleanResponse(res);
          if (clean && clean.ok) {
            const copy = clean.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return clean;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then(async (res) => {
        if (isValidShellAsset(url.pathname, res)) {
          const clean = await cleanResponse(res);
          const copy = clean.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          return clean;
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
