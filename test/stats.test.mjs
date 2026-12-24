import assert from 'node:assert/strict';
import test from 'node:test';
import { computeLocalStats } from '../src/stats.mjs';

const at = (d, h = 12) => new Date(2026, 4, d, h).getTime();
const entry = (k, t, s) => ({ k, t, s, p: s, m: 'm', i: 1, w: 10, r: 100, o: 1000 });
const now = at(20, 15);
const stats = computeLocalStats([entry('a', at(20, 14), 'new'), entry('b', at(20, 9), 'old'), entry('c', at(14, 0), 'old'), entry('d', at(1), 'old')], now);

test('spans hold the right requests', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(stats.spans).map(([k, v]) => [k, v.totals.requests])), { session: 1, today: 2, week: 3, month: 4, all: 4 });
});

test('input includes cache traffic, and total is input plus output', () => {
  const { input, output, total, average } = stats.spans.today.totals;
  assert.deepEqual({ input, output, total, average }, { input: 222, output: 2000, total: 2222, average: 1111 });
});

test('buckets are continuous and add up to the total', () => {
  for (const span of Object.values(stats.spans)) assert.equal(span.buckets.reduce((s, b) => s + b.total, 0), span.totals.total);
  assert.equal(stats.spans.week.buckets.length, 7);
  assert.equal(stats.spans.today.unit, 'hour');
  assert.equal(stats.spans.today.hours[9], 1111);
});

test('the current session is the one that answered last', () => assert.equal(stats.sessions[0].id, 'new'));
test('nothing recorded gives null rather than zeros', () => assert.equal(computeLocalStats([], now), null));
