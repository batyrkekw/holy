import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.mjs';

export function tempConfig(env = {}) {
  const root = mkdtempSync(join(tmpdir(), 'archive-'));
  return loadConfig({ CLAUDE_CONFIG_DIR: join(root, 'claude'), FORBIDDEN_ARCHIVE_HOME: join(root, 'data'), ...env });
}

export const line = ({ id = 'm1', request = 'r1', time = '2026-01-10T10:00:00Z', session = 's1', cwd = '/w/holy', usage = {}, ...rest } = {}) =>
  JSON.stringify({
    type: 'assistant', timestamp: time, sessionId: session, cwd, requestId: request,
    message: { id, model: 'claude-opus-5-6', usage: { input_tokens: 2, cache_creation_input_tokens: 30, cache_read_input_tokens: 400, output_tokens: 5, ...usage } },
    ...rest,
  });
