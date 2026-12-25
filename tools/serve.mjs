// Tiny static server for local use: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
export const serve = port => new Promise(ok => {
  const s = createServer(async (q, r) => {
    try {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
      const f = normalize(join(root, p)); if (!f.startsWith(root) || f.slice(root.length).split(sep).some(x => x.startsWith('.'))) throw 0;
      const b = await readFile(f); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(b);
    } catch { r.writeHead(404); r.end('Not found'); }
  }).listen(port, '127.0.0.1', () => ok(s));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) { const port = +process.argv[2] || 8080; await serve(port); console.log(`http://localhost:${port}`); }
