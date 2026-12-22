import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.resolve(path.dirname(__filename));
const INDEX_FILE = path.join(__dirname, 'index.html');

const app = express();
app.disable('x-powered-by');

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
]);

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
    normalized.split('/').some((seg) => seg.startsWith('.') && seg !== '')
  ) {
    return res.status(404).end();
  }

  return next();
});

app.use(express.static(__dirname, { index: 'index.html', dotfiles: 'ignore' }));

app.use((req, res, next) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(INDEX_FILE);
  }
  return next();
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
