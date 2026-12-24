import assert from 'node:assert/strict';
import test from 'node:test';
import { Collector } from '../src/collector.mjs';
import { OrganizationSource } from '../src/sources/organization.mjs';
import { ServiceSource } from '../src/sources/service.mjs';
import { tempConfig } from './helpers.mjs';

const DAY = 86_400_000;
const now = Date.parse('2026-05-20T10:30:00Z');
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const bucket = (start, length, result) => ({ starting_at: new Date(start).toISOString(), ending_at: new Date(start + length).toISOString(), results: [result] });
// Field names follow the examples in Anthropic's API reference.
const usage = { uncached_input_tokens: 1500, cache_read_input_tokens: 200, output_tokens: 500, cache_creation: { ephemeral_1h_input_tokens: 10, ephemeral_5m_input_tokens: 20 } };

function anthropic(overrides = {}) {
  const calls = [];
  const fetchImpl = async (raw, options) => {
    const url = new URL(raw);
    calls.push({ url, headers: options.headers });
    const path = url.pathname.replace('/v1/organizations', '');
    if (overrides[path]) return overrides[path]();
    if (path === '/cost_report') return reply({ data: [bucket(now - DAY, DAY, { amount: '123.78912', currency: 'USD' })], next_page: null });
    if (path === '/rate_limits') return reply({ data: [{ group: { type: 'model_group', display_name: 'Opus' }, models: ['x'], limits: [{ type: 'requests_per_minute', value: 4000 }] }, { group: { type: 'batch' }, models: null, limits: [] }], next_page: null });
    if (url.searchParams.get('bucket_width') === '1h') return reply({ data: [], next_page: null });
    return url.searchParams.get('page')
      ? reply({ data: [bucket(now - DAY, DAY, usage)], next_page: null })
      : reply({ data: [bucket(now - 2 * DAY, DAY, usage)], has_more: true, next_page: 'p2' });
  };
  return { calls, fetchImpl };
}

test('without a key nothing is requested', async () => {
  const { calls, fetchImpl } = anthropic();
  assert.equal((await new OrganizationSource({ adminKey: null }, { fetchImpl }).refresh(now)).status, 'unconfigured');
  assert.equal(calls.length, 0);
});

test('usage is paged and summed, cost converts from cents, a day without buckets is unknown', async () => {
  const { calls, fetchImpl } = anthropic();
  const state = await new OrganizationSource({ adminKey: 'k' }, { fetchImpl }).refresh(now);
  assert.equal(state.status, 'ok');
  assert.deepEqual([state.month.input, state.month.output], [2 * 1730, 1000]);
  assert.equal(state.today, null);
  assert.equal(state.costUsd.toFixed(4), '1.2379');
  assert.deepEqual(state.rateLimits, [{ name: 'Opus', limits: { requests_per_minute: 4000 } }]);
  assert.ok(calls.every((c) => c.url.host === 'api.anthropic.com' && c.headers['x-api-key'] === 'k'));
});

test('one refused report leaves the others standing', async () => {
  const { fetchImpl } = anthropic({ '/cost_report': () => reply({ error: { message: 'no' } }, 403) });
  const state = await new OrganizationSource({ adminKey: 'k' }, { fetchImpl }).refresh(now);
  assert.equal(state.status, 'partial');
  assert.equal(state.costUsd, null);
  assert.equal(state.month.output, 1000);
});

test('a rejected key is one readable error after one request', async () => {
  let calls = 0;
  const fetchImpl = async () => (calls++, reply({ error: { message: 'invalid x-api-key' } }, 401));
  await assert.rejects(new OrganizationSource({ adminKey: 'k' }, { fetchImpl }).refresh(now), /HTTP 401: invalid x-api-key/);
  assert.equal(calls, 1);
});

test('losing the connection keeps the last reading, marks it, and hides the key', async () => {
  const { fetchImpl } = anthropic();
  let online = true;
  const collector = new Collector(tempConfig({ ANTHROPIC_ADMIN_KEY: 'sk-secret' }), {
    fetchImpl: async (url, options) => {
      if (!online) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
      if (url.includes('status.claude.com')) return reply({ status: { description: 'Fine' }, components: [{ name: 'Claude Code', status: 'operational' }], incidents: [] });
      return fetchImpl(url, options);
    },
  });
  await collector.refresh();
  online = false;
  for (const source of Object.values(collector.sources)) source.triedAt = 0;
  const state = await collector.refresh();
  assert.equal(state.service.status, 'error');
  assert.match(state.service.detail, /Cannot reach status\.claude\.com \(ENOTFOUND\)/);
  assert.equal(state.service.components.length, 1);
  assert.equal(state.organization.month.output, 1000);
  assert.ok(!JSON.stringify(state).includes('sk-secret'));
});

test('service components are matched by name', async () => {
  const fetchImpl = async () => reply({ components: [{ name: 'Claude API (api.anthropic.com)', status: 'operational' }, { name: 'Claude Cowork', status: 'major_outage' }] });
  const state = await new ServiceSource({ fetchImpl }).refresh();
  assert.deepEqual(state.components.map((c) => c.key), ['api']);
});
