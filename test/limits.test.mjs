import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { installBridge, uninstallBridge } from '../src/bridge/install.mjs';
import { nextReading } from '../src/bridge/statusline.mjs';
import { LimitsSource, pickWindows } from '../src/sources/limits.mjs';
import { tempConfig } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../src/bridge/statusline.mjs', import.meta.url));
const soon = Math.floor(Date.now() / 1000) + 3600;
const payload = (used, extra = {}) => ({
  session_id: 's1', model: { id: 'x', display_name: 'Opus' }, cost: { total_api_duration_ms: used },
  rate_limits: { five_hour: { used_percentage: used, resets_at: soon } }, ...extra,
});
const run = (config, input) => spawnSync(process.execPath, [SCRIPT], {
  input, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config.claudeDir, FORBIDDEN_ARCHIVE_HOME: config.dataDir },
});

test('what the status line is handed becomes the reading', async () => {
  const config = tempConfig();
  assert.equal(run(config, JSON.stringify(payload(56))).stdout, 'Opus · 5h 56%\n');
  const state = await new LimitsSource(config).refresh();
  assert.equal(state.status, 'ok');
  assert.equal(state.windows.five_hour.remainingPercent, 44);
  assert.equal(state.windows.seven_day, null);
});

test('without the bridge there are no numbers at all', async () => {
  const state = await new LimitsSource(tempConfig()).refresh();
  assert.equal(state.status, 'unconfigured');
  assert.deepEqual(Object.values(state.windows), [null, null, null]);
});

test('a window past its reset has unknown usage, not its last value', () => {
  const rateLimits = { five_hour: { used_percentage: 90, resets_at: 100 } };
  const { five_hour: w } = pickWindows([{ observedAt: 1, rateLimits }], 100_001);
  assert.equal(w.elapsed, true);
  assert.equal(w.usedPercent, null);
});

test('an idle session repeating old data does not outrank a newer reading', () => {
  const idle = nextReading(nextReading(null, payload(20), 1000), payload(20), 9000);
  assert.equal(idle.observedAt, 1000);
  const busy = nextReading(null, payload(60), 5000);
  assert.equal(pickWindows([idle, busy], 0).five_hour.usedPercent, 60);
});

test('installing keeps every other setting and the existing status line; removing restores them', () => {
  const config = tempConfig();
  const before = { model: 'opus', statusLine: { type: 'command', command: 'cat >/dev/null; echo mine', padding: 2 } };
  mkdirSync(config.claudeDir, { recursive: true });
  writeFileSync(config.claudeSettings, JSON.stringify(before));

  const { backup } = installBridge(config);
  installBridge(config); // Twice must not make the bridge wrap itself.
  assert.deepEqual(JSON.parse(readFileSync(backup, 'utf8')), before);
  const after = JSON.parse(readFileSync(config.claudeSettings, 'utf8'));
  assert.equal(after.model, 'opus');
  assert.equal(after.statusLine.padding, 2);
  assert.match(after.statusLine.command, /bridge\/statusline\.mjs"$/);
  assert.equal(run(config, JSON.stringify(payload(5))).stdout, 'mine\n');

  uninstallBridge(config);
  assert.deepEqual(JSON.parse(readFileSync(config.claudeSettings, 'utf8')), before);
});

test('unreadable settings are never overwritten', () => {
  const config = tempConfig();
  mkdirSync(config.claudeDir, { recursive: true });
  writeFileSync(config.claudeSettings, '{ "model": ');
  assert.throws(() => installBridge(config));
  assert.equal(readFileSync(config.claudeSettings, 'utf8'), '{ "model": ');
  assert.equal(existsSync(config.bridgeConfig), false);
});

test('malformed input does not break the status line', () => assert.equal(run(tempConfig(), 'not json').status, 0));
