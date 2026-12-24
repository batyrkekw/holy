import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Ledger } from '../src/ledger.mjs';
import { parseLine, TranscriptSource } from '../src/sources/transcripts.mjs';
import { line, tempConfig } from './helpers.mjs';

function setup() {
  const config = tempConfig();
  const dir = join(config.projectsDir, 'p');
  mkdirSync(join(dir, 's1', 'subagents'), { recursive: true });
  const ledger = new Ledger(config.ledgerDir);
  return { config, dir, ledger, source: new TranscriptSource(config, ledger) };
}
const totals = (ledger) => [...ledger.values()].reduce((s, e) => ({ n: s.n + 1, in: s.in + e.i + e.w + e.r, out: s.out + e.o }), { n: 0, in: 0, out: 0 });

test('a response written once per content block is counted once', async () => {
  const { dir, ledger, source } = setup();
  writeFileSync(join(dir, 's1.jsonl'), `${line()}\n${line()}\n${line()}\n`);
  assert.equal((await source.refresh()).status, 'ok');
  assert.deepEqual(totals(ledger), { n: 1, in: 432, out: 5 });
});

test('a later line with the final output count replaces a partial one', async () => {
  const { config, dir, ledger, source } = setup();
  writeFileSync(join(dir, 's1.jsonl'), `${line({ usage: { output_tokens: 1 } })}\n${line({ usage: { output_tokens: 90 } })}\n`);
  await source.refresh();
  assert.equal(totals(ledger).out, 90);
  assert.equal(totals(new Ledger(config.ledgerDir)).out, 90, 'also after reloading from disk');
});

test('only new complete lines are read, and a half-written line waits', async () => {
  const { dir, ledger, source } = setup();
  const file = join(dir, 's1.jsonl');
  const second = line({ id: 'm2' });
  writeFileSync(file, `${line()}\n${second.slice(0, 40)}`);
  await source.refresh();
  assert.equal(totals(ledger).n, 1);
  appendFileSync(file, `${second.slice(40)}\n`);
  await source.refresh();
  assert.equal(totals(ledger).n, 2);
});

test('lines longer than one read chunk are parsed', async () => {
  const { dir, ledger, source } = setup();
  writeFileSync(join(dir, 's1.jsonl'), `${line({ filler: 'ж'.repeat(1_500_000) })}\n${line({ id: 'm2' })}\n`);
  await source.refresh();
  assert.equal(totals(ledger).n, 2);
});

test('subagents count; a fork repeating a response does not', async () => {
  const { dir, ledger, source } = setup();
  writeFileSync(join(dir, 's1.jsonl'), `${line()}\n`);
  writeFileSync(join(dir, 's1', 'subagents', 'agent-a.jsonl'), `${line({ id: 'm2' })}\n`);
  await source.refresh();
  writeFileSync(join(dir, 's2.jsonl'), `${line({ session: 's2' })}\n${line({ id: 'm3', session: 's2' })}\n`);
  await source.refresh();
  assert.equal(totals(ledger).n, 3);
  assert.deepEqual([...ledger.values()].map((e) => e.s), ['s1', 's1', 's2']);
});

test('history survives deletion of the transcripts and a restart', async () => {
  const { config, dir, source } = setup();
  writeFileSync(join(dir, 's1.jsonl'), `${line()}\n`);
  await source.refresh();
  rmSync(dir, { recursive: true });
  await source.refresh();
  assert.equal(totals(new Ledger(config.ledgerDir)).n, 1);
});

test('a missing transcript directory is reported, not treated as zero', async () => {
  const config = tempConfig();
  assert.equal((await new TranscriptSource(config, new Ledger(config.ledgerDir)).refresh()).status, 'absent');
});

test('lines that are not billed model responses are ignored', () => {
  assert.equal(parseLine(line({ isApiErrorMessage: true })), null);
  assert.equal(parseLine('{"type":"assistant","usage" broken'), null);
  assert.equal(parseLine(JSON.stringify({ type: 'user', message: { content: 'the "assistant" said "usage"' } })), null);
  assert.equal(parseLine(line({ cwd: 'C:\\work\\holy' })).p, 'holy');
});
