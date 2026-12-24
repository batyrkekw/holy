import assert from 'node:assert/strict';
import { request } from 'node:http';
import test from 'node:test';
import { createArchiveServer, isArchive, listen } from '../src/server.mjs';

const server = createArchiveServer({ snapshot: () => ({ a: 1 }), refresh: async () => ({ a: 2 }) });
const port = await listen(server, 0);
test.after(() => server.close());

const call = (path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port, path, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; }).on('end', () => resolve({ status: res.statusCode, body }));
  }).on('error', reject).end();
});

test('serves the interface and the state', async () => {
  assert.equal((await call('/')).status, 200);
  assert.equal((await call('/js/main.js')).status, 200);
  assert.equal((await call('/api/state')).body, '{"a":1}');
  assert.equal(await isArchive(port), true);
});
test('refuses a foreign Host header', async () => assert.equal((await call('/api/state', { headers: { host: 'evil.example' } })).status, 403));
test('refuses a cross-site refresh', async () => {
  assert.equal((await call('/api/refresh', { method: 'POST' })).status, 403);
  assert.equal((await call('/api/refresh', { method: 'POST', headers: { 'x-archive': '1' } })).body, '{"a":2}');
});
test('serves nothing outside public/', async () => {
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fsrc%2fconfig.mjs', '/%zz']) assert.equal((await call(path)).status, 404, path);
});
