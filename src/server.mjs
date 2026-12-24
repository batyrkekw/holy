import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { APP_ID, ROOT } from './config.mjs';

const PUBLIC = join(ROOT, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** The interface and its two endpoints, reachable from this machine only. */
export function createArchiveServer(collector, { onRequest = () => {} } = {}) {
  return createServer(async (req, res) => {
    const send = (status, type, body) => res.writeHead(status, { ...HEADERS, 'content-type': type }).end(body);
    const json = (status, value) => send(status, 'application/json; charset=utf-8', JSON.stringify(value));
    try {
      // A page on another site can point its own hostname at 127.0.0.1; its Host header gives it away.
      const { port } = req.socket.address();
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return json(403, { error: 'Forbidden host' });
      const { pathname } = new URL(req.url, 'http://localhost');

      if (pathname === '/api/identity') return json(200, { app: APP_ID });
      onRequest();
      if (pathname === '/api/state' && req.method === 'GET') return json(200, collector.snapshot());
      if (pathname === '/api/refresh' && req.method === 'POST') {
        // A custom header cannot be sent cross-origin without a preflight, which is never granted.
        if (!req.headers['x-archive']) return json(403, { error: 'Missing x-archive header' });
        return json(200, await collector.refresh());
      }
      if (req.method !== 'GET') return json(405, { error: 'Method not allowed' });

      const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
      if (!file.startsWith(PUBLIC + sep) || !TYPES[extname(file)]) return json(404, { error: 'Not found' });
      return send(200, TYPES[extname(file)], await readFile(file));
    } catch (err) {
      if (err.code === 'ENOENT' || err instanceof URIError) return json(404, { error: 'Not found' });
      console.error(err);
      return json(500, { error: 'Internal error' });
    }
  });
}

/** Is an archive already being served on this port? */
export async function isArchive(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/identity`, { signal: AbortSignal.timeout(1_500) });
    return (await res.json()).app === APP_ID;
  } catch {
    return false;
  }
}

export function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server.address().port);
    });
  });
}
